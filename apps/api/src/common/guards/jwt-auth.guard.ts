import { type ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { RequestContext } from '../context/request-context';
import { type AuthUser } from '../context/tenant-context';
import { IS_PUBLIC_KEY } from '../decorators/auth.decorators';
import { AppException } from '../errors/app.exception';

/** Global guard: every route requires a valid access token unless marked @Public(). */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  override canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;
    return super.canActivate(context);
  }

  override handleRequest<TUser = AuthUser>(err: unknown, user: TUser | false): TUser {
    if (err || !user) {
      if (err instanceof AppException) throw err;
      throw new AppException('UNAUTHENTICATED', 'Authentication required', HttpStatus.UNAUTHORIZED);
    }
    RequestContext.set({ userId: (user as unknown as AuthUser).userId });
    return user;
  }
}
