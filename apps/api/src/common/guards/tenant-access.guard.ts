import { type CanActivate, type ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { type PermissionKey, TENANT_HEADER } from '@zylvexa/contracts';
import { type Request } from 'express';
import { MembershipResolver } from '../../modules/tenants/membership-resolver.service';
import { RequestContext } from '../context/request-context';
import { type AuthUser, type TenantContext } from '../context/tenant-context';
import {
  PERMISSIONS_KEY,
  TENANT_SCOPED_KEY,
  WITHOUT_SUBSCRIPTION_KEY,
} from '../decorators/auth.decorators';
import { AppException } from '../errors/app.exception';
import { headerValue } from '../utils/http';
import { subscriptionInactive } from '../../modules/subscriptions/entitlements.service';
import { isReadOnly } from '../../modules/subscriptions/subscription-state';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Global guard enforcing tenant isolation and RBAC on tenant-scoped routes:
 *   1. authenticated user, 2. active membership in the selected tenant,
 *   3. tenant is active, 4. every required permission is granted,
 *   5. the business has a subscription, unless the request only reads.
 * Resource/branch scope is then enforced in the services using the TenantContext.
 */
@Injectable()
export class TenantAccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly memberships: MembershipResolver,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    const scoped = this.reflector.getAllAndOverride<boolean>(TENANT_SCOPED_KEY, targets);
    if (!scoped) return true;

    const required =
      this.reflector.getAllAndOverride<PermissionKey[]>(PERMISSIONS_KEY, targets) ?? [];
    const req = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthUser; tenantContext?: TenantContext }>();
    const user = req.user;
    if (!user) {
      throw new AppException('UNAUTHENTICATED', 'Authentication required', HttpStatus.UNAUTHORIZED);
    }

    const tenantId = headerValue(req, TENANT_HEADER);
    if (!tenantId || !UUID_RE.test(tenantId)) {
      throw new AppException(
        'TENANT_REQUIRED',
        `A valid ${TENANT_HEADER} header is required`,
        HttpStatus.BAD_REQUEST,
      );
    }

    const tenantContext = await this.memberships.resolve(user.userId, tenantId);
    if (!tenantContext) {
      // Same response whether the tenant does not exist or the user is not a member.
      throw new AppException(
        'TENANT_ACCESS_DENIED',
        'You do not have access to this business',
        HttpStatus.FORBIDDEN,
      );
    }

    const missing = required.filter((p) => !tenantContext.permissions.has(p));
    if (missing.length > 0) {
      throw new AppException(
        'FORBIDDEN',
        'You do not have permission to perform this action',
        HttpStatus.FORBIDDEN,
        [{ missingPermissions: missing }],
      );
    }

    const changes = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
    if (
      changes &&
      isReadOnly(tenantContext.subscription.status) &&
      !this.reflector.getAllAndOverride<boolean>(WITHOUT_SUBSCRIPTION_KEY, targets)
    ) {
      throw subscriptionInactive();
    }

    req.tenantContext = tenantContext;
    RequestContext.set({ tenantId: tenantContext.tenantId });
    return true;
  }
}
