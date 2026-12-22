import { HttpStatus, Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { AppConfigService } from '../../config/app-config.service';
import { AppException } from '../../common/errors/app.exception';
import { type AuthUser } from '../../common/context/tenant-context';
import { SessionService } from './session.service';

export const JWT_ISSUER = 'zylvexa-api';
export const JWT_AUDIENCE = 'zylvexa';

interface AccessTokenPayload {
  sub: string;
  sid: string;
  email: string;
}

/**
 * Validates short-lived access tokens and checks that the session is still active,
 * so logout and session revocation take effect immediately.
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    config: AppConfigService,
    private readonly sessions: SessionService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: config.get('JWT_ACCESS_SECRET'),
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      algorithms: ['HS256'],
      ignoreExpiration: false,
    });
  }

  async validate(payload: AccessTokenPayload): Promise<AuthUser> {
    if (!(await this.sessions.isActive(payload.sid, payload.sub))) {
      throw new AppException('UNAUTHENTICATED', 'Session has ended', HttpStatus.UNAUTHORIZED);
    }
    return { userId: payload.sub, sessionId: payload.sid, email: payload.email };
  }
}
