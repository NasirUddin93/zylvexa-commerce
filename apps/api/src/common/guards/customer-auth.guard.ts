import { type CanActivate, type ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { STOREFRONT_HOST_HEADER } from '@zylvexa/contracts';
import { type Request } from 'express';
import { CustomerSessionsService } from '../../modules/customers/customer-sessions.service';
import { StorefrontService } from '../../modules/storefront/storefront.service';
import { type CustomerContext } from '../context/customer-context';
import { RequestContext } from '../context/request-context';
import { AppException } from '../errors/app.exception';
import { headerValue } from '../utils/http';

/** Requires a customer session at the store the request was sent to. Use through @CustomerRoute(). */
@Injectable()
export class CustomerAuthGuard implements CanActivate {
  constructor(
    private readonly storefront: StorefrontService,
    private readonly sessions: CustomerSessionsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request & { customer?: CustomerContext }>();
    const store = await this.storefront.resolveTenant(headerValue(req, STOREFRONT_HOST_HEADER));
    const token = /^Bearer (\S{1,200})$/i.exec(headerValue(req, 'authorization') ?? '')?.[1];
    const session = token ? await this.sessions.resolve(store.id, token) : null;
    if (!session) {
      throw new AppException('UNAUTHENTICATED', 'Please sign in', HttpStatus.UNAUTHORIZED);
    }
    req.customer = { tenantId: store.id, currency: store.currency, ...session };
    RequestContext.set({ tenantId: store.id });
    return true;
  }
}
