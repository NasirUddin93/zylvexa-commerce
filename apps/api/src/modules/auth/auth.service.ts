import { HttpStatus, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { type User } from '@prisma/client';
import { type MeDto, type UserDto } from '@zylvexa/contracts';
import { AppConfigService } from '../../config/app-config.service';
import { type AuthUser } from '../../common/context/tenant-context';
import { AppException } from '../../common/errors/app.exception';
import { PrismaService } from '../../database/prisma.service';
import { MetricsService } from '../../infrastructure/metrics/metrics.service';
import { OutboxService } from '../../infrastructure/outbox/outbox.service';
import { AuditService } from '../audit-logs/audit.service';
import { MembershipResolver } from '../tenants/membership-resolver.service';
import { type ChangePasswordDto, type LoginDto, type RegisterDto } from './dto/auth.dto';
import { JWT_AUDIENCE, JWT_ISSUER } from './jwt.strategy';
import { PasswordService } from './password.service';
import { SessionService } from './session.service';
import { UserTokensService } from './user-tokens.service';

export interface AuthResult {
  user: UserDto;
  accessToken: string;
  accessTokenExpiresIn: number;
  refreshToken: string;
}

export function toUserDto(user: User): UserDto {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    emailVerified: !!user.emailVerifiedAt,
    createdAt: user.createdAt.toISOString(),
  };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly userTokens: UserTokensService,
    private readonly jwt: JwtService,
    private readonly config: AppConfigService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly metrics: MetricsService,
    private readonly memberships: MembershipResolver,
  ) {}

  async register(dto: RegisterDto): Promise<AuthResult> {
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (existing) throw AppException.conflict('An account with this email already exists');

    const passwordHash = await this.passwords.hash(dto.password);
    const user = await this.prisma.transaction(async (tx) => {
      const created = await tx.user.create({
        data: { email: dto.email, name: dto.name, passwordHash },
      });
      await this.outbox.publish(tx, 'user.registered', { userId: created.id });
      await this.audit.record(
        {
          action: 'auth.registered',
          entityType: 'user',
          entityId: created.id,
          actorId: created.id,
        },
        tx,
      );
      return created;
    });
    return this.startSession(user);
  }

  async login(dto: LoginDto): Promise<AuthResult> {
    const invalid = () => {
      this.metrics.authFailures.inc();
      return new AppException(
        'INVALID_CREDENTIALS',
        'Invalid email or password',
        HttpStatus.UNAUTHORIZED,
      );
    };

    const user = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (!user) {
      await this.passwords.verifyDummy(dto.password);
      throw invalid();
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new AppException(
        'ACCOUNT_LOCKED',
        'Too many failed attempts. Try again later or reset your password.',
        HttpStatus.LOCKED,
      );
    }

    const valid = await this.passwords.verify(user.passwordHash, dto.password);
    if (!valid) {
      const locked = await this.countFailure(user.id);
      await this.audit.record({
        action: locked ? 'auth.account_locked' : 'auth.login_failed',
        entityType: 'user',
        entityId: user.id,
        actorId: user.id,
      });
      throw invalid();
    }
    if (user.status !== 'ACTIVE') {
      throw new AppException('FORBIDDEN', 'This account is disabled', HttpStatus.FORBIDDEN);
    }

    const rehash = this.passwords.needsRehash(user.passwordHash)
      ? await this.passwords.hash(dto.password)
      : undefined;
    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: { failedLoginCount: 0, lockedUntil: null, passwordHash: rehash },
    });
    await this.audit.record({
      action: 'auth.login',
      entityType: 'user',
      entityId: user.id,
      actorId: user.id,
    });
    return this.startSession(updated);
  }

  async refresh(rawToken: string | undefined): Promise<AuthResult> {
    if (!rawToken) {
      throw new AppException('TOKEN_INVALID', 'Refresh token is required', HttpStatus.UNAUTHORIZED);
    }
    const issued = await this.sessions.rotate(rawToken);
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: issued.userId } });
    return this.buildResult(user, issued.sessionId, issued.refreshToken);
  }

  async logout(auth: AuthUser): Promise<void> {
    await this.sessions.revoke(auth.sessionId, 'logout', auth.userId);
    await this.audit.record({
      action: 'auth.logout',
      entityType: 'session',
      entityId: auth.sessionId,
    });
  }

  async logoutAll(auth: AuthUser): Promise<{ revoked: number }> {
    const revoked = await this.sessions.revokeAll(auth.userId, 'logout_all');
    await this.audit.record({
      action: 'auth.logout_all',
      entityType: 'user',
      entityId: auth.userId,
      metadata: { revoked },
    });
    return { revoked };
  }

  async revokeSession(auth: AuthUser, sessionId: string): Promise<void> {
    const revoked = await this.sessions.revoke(sessionId, 'revoked_by_user', auth.userId);
    if (!revoked) throw AppException.notFound('Session');
    await this.audit.record({
      action: 'auth.session_revoked',
      entityType: 'session',
      entityId: sessionId,
    });
  }

  listSessions(userId: string) {
    return this.sessions.list(userId);
  }

  async forgotPassword(email: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    // Identical response whether or not the account exists (no user enumeration).
    if (!user || user.status !== 'ACTIVE') return;
    await this.prisma.transaction(async (tx) => {
      await this.outbox.publish(tx, 'user.password_reset_requested', { userId: user.id });
      await this.audit.record(
        {
          action: 'auth.password_reset_requested',
          entityType: 'user',
          entityId: user.id,
          actorId: user.id,
        },
        tx,
      );
    });
  }

  async resetPassword(token: string, password: string): Promise<void> {
    const userId = await this.userTokens.consume(token, 'PASSWORD_RESET');
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        passwordHash: await this.passwords.hash(password),
        passwordChangedAt: new Date(),
        failedLoginCount: 0,
        lockedUntil: null,
      },
    });
    await this.sessions.revokeAll(userId, 'password_reset');
    await this.audit.record({
      action: 'auth.password_reset',
      entityType: 'user',
      entityId: userId,
      actorId: userId,
    });
  }

  async changePassword(auth: AuthUser, dto: ChangePasswordDto): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: auth.userId } });
    if (!(await this.passwords.verify(user.passwordHash, dto.currentPassword))) {
      throw new AppException(
        'INVALID_CREDENTIALS',
        'Current password is incorrect',
        HttpStatus.BAD_REQUEST,
      );
    }
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: await this.passwords.hash(dto.newPassword),
        passwordChangedAt: new Date(),
      },
    });
    // A reset link that somebody else asked for must not undo the change.
    await this.userTokens.revoke(user.id, 'PASSWORD_RESET');
    await this.sessions.revokeAll(user.id, 'password_changed', auth.sessionId);
    await this.audit.record({
      action: 'auth.password_changed',
      entityType: 'user',
      entityId: user.id,
    });
  }

  async verifyEmail(token: string): Promise<void> {
    const userId = await this.userTokens.consume(token, 'EMAIL_VERIFICATION');
    await this.prisma.user.update({ where: { id: userId }, data: { emailVerifiedAt: new Date() } });
    await this.audit.record({
      action: 'auth.email_verified',
      entityType: 'user',
      entityId: userId,
      actorId: userId,
    });
  }

  async resendVerification(auth: AuthUser): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: auth.userId } });
    if (user.emailVerifiedAt) return;
    await this.prisma.transaction((tx) =>
      this.outbox.publish(tx, 'user.verification_requested', { userId: user.id }),
    );
  }

  async me(auth: AuthUser, selectedTenantId?: string): Promise<MeDto> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: auth.userId },
      include: {
        memberships: {
          where: { status: 'ACTIVE', tenant: { status: 'ACTIVE' } },
          include: { tenant: true, roles: { include: { role: { select: { name: true } } } } },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    let activeTenant: MeDto['activeTenant'] = null;
    if (selectedTenantId) {
      const ctx = await this.memberships.resolve(auth.userId, selectedTenantId);
      const membership = user.memberships.find((m) => m.tenantId === selectedTenantId);
      if (ctx && membership) {
        activeTenant = {
          id: membership.tenant.id,
          name: membership.tenant.name,
          slug: membership.tenant.slug,
          currency: membership.tenant.currency,
          permissions: [...ctx.permissions].sort(),
          allBranches: ctx.allBranches,
          branchIds: [...ctx.branchIds],
          subscription: ctx.subscription,
        };
      }
    }
    return {
      user: toUserDto(user),
      tenants: user.memberships.map((m) => ({
        id: m.tenant.id,
        name: m.tenant.name,
        slug: m.tenant.slug,
        status: m.tenant.status,
        currency: m.tenant.currency,
        role: m.roles.map((r) => r.role.name),
      })),
      activeTenant,
    };
  }

  /** Counts in the database, so that guesses sent at the same time all count. True: now locked. */
  private async countFailure(id: string): Promise<boolean> {
    const { failedLoginCount } = await this.prisma.user.update({
      where: { id },
      data: { failedLoginCount: { increment: 1 } },
      select: { failedLoginCount: true },
    });
    if (failedLoginCount < this.config.get('AUTH_MAX_FAILED_LOGINS')) return false;
    const lockedUntil = new Date(Date.now() + this.config.get('AUTH_LOCKOUT_MINUTES') * 60_000);
    await this.prisma.user.update({ where: { id }, data: { failedLoginCount: 0, lockedUntil } });
    return true;
  }

  private async startSession(user: User): Promise<AuthResult> {
    const issued = await this.sessions.create(user.id);
    return this.buildResult(user, issued.sessionId, issued.refreshToken);
  }

  private async buildResult(
    user: User,
    sessionId: string,
    refreshToken: string,
  ): Promise<AuthResult> {
    const expiresIn = this.config.get('JWT_ACCESS_TTL_SECONDS');
    const accessToken = await this.jwt.signAsync(
      { sub: user.id, sid: sessionId, email: user.email },
      { expiresIn, issuer: JWT_ISSUER, audience: JWT_AUDIENCE, algorithm: 'HS256' },
    );
    return { user: toUserDto(user), accessToken, accessTokenExpiresIn: expiresIn, refreshToken };
  }
}
