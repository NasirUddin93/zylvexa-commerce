import {
  applyDecorators,
  createParamDecorator,
  type ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { type PermissionKey, TENANT_HEADER } from '@zylvexa/contracts';
import { type AuthUser, type TenantContext } from '../context/tenant-context';

export const IS_PUBLIC_KEY = 'zylvexa:isPublic';
export const TENANT_SCOPED_KEY = 'zylvexa:tenantScoped';
export const PERMISSIONS_KEY = 'zylvexa:permissions';

/** Opts a route out of authentication. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/** Stricter rate limit for routes that check or send credentials. */
export const AuthThrottle = () =>
  Throttle({ default: { limit: Number(process.env.AUTH_THROTTLE_LIMIT ?? 10), ttl: 60_000 } });

/**
 * Requires an active tenant membership for the tenant selected in the `x-tenant-id` header,
 * plus every listed permission. With no permissions, membership alone is required.
 */
export function RequirePermissions(...permissions: PermissionKey[]) {
  return applyDecorators(
    SetMetadata(TENANT_SCOPED_KEY, true),
    SetMetadata(PERMISSIONS_KEY, permissions),
    ApiBearerAuth(),
    ApiHeader({ name: TENANT_HEADER, required: true, description: 'Active tenant id' }),
  );
}

export const TenantScoped = () => RequirePermissions();

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  return ctx.switchToHttp().getRequest().user as AuthUser;
});

export const CurrentTenant = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): TenantContext => {
    const tenant = ctx.switchToHttp().getRequest().tenantContext as TenantContext | undefined;
    if (!tenant)
      throw new Error('CurrentTenant used on a route without RequirePermissions/TenantScoped');
    return tenant;
  },
);
