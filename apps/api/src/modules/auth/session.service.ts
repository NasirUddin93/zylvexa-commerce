import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AppConfigService } from '../../config/app-config.service';
import { AppException } from '../../common/errors/app.exception';
import { RequestContext } from '../../common/context/request-context';
import { randomToken, sha256 } from '../../common/utils/crypto';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';

export interface IssuedRefreshToken {
  sessionId: string;
  userId: string;
  refreshToken: string;
}

/**
 * Device sessions with rotating refresh tokens.
 * Every refresh consumes the presented token and issues a new one. Presenting a consumed
 * token again means it was copied: the whole session is revoked (reuse detection).
 */
@Injectable()
export class SessionService {
  private readonly logger = new Logger(SessionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly audit: AuditService,
  ) {}

  private get ttlMs(): number {
    return this.config.get('REFRESH_TOKEN_TTL_DAYS') * 24 * 3600 * 1000;
  }

  async create(userId: string): Promise<IssuedRefreshToken> {
    const ctx = RequestContext.get();
    const refreshToken = randomToken(48);
    const expiresAt = new Date(Date.now() + this.ttlMs);
    const session = await this.prisma.session.create({
      data: {
        userId,
        userAgent: ctx?.userAgent ?? null,
        ip: ctx?.ip ?? null,
        expiresAt,
        refreshTokens: { create: { tokenHash: sha256(refreshToken), expiresAt } },
      },
    });
    return { sessionId: session.id, userId, refreshToken };
  }

  async rotate(rawToken: string): Promise<IssuedRefreshToken> {
    const invalid = () =>
      new AppException(
        'TOKEN_INVALID',
        'Invalid or expired refresh token',
        HttpStatus.UNAUTHORIZED,
      );

    const token = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: sha256(rawToken) },
      include: { session: { include: { user: { select: { status: true } } } } },
    });
    if (!token) throw invalid();
    const { session } = token;

    if (session.revokedAt) throw invalid();
    if (token.usedAt) return this.handleReuse(session.id, session.userId);
    if (token.expiresAt < new Date() || session.expiresAt < new Date()) throw invalid();
    if (session.user.status !== 'ACTIVE') {
      await this.revoke(session.id, 'user_disabled');
      throw invalid();
    }

    const refreshToken = randomToken(48);
    const rotated = await this.prisma.$transaction(async (tx) => {
      // Conditional update: two concurrent refreshes with the same token cannot both win.
      const consumed = await tx.refreshToken.updateMany({
        where: { id: token.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (consumed.count === 0) return false;
      await tx.refreshToken.create({
        data: {
          sessionId: session.id,
          tokenHash: sha256(refreshToken),
          expiresAt: session.expiresAt,
        },
      });
      const ctx = RequestContext.get();
      await tx.session.update({
        where: { id: session.id },
        data: {
          lastUsedAt: new Date(),
          ip: ctx?.ip ?? session.ip,
          userAgent: ctx?.userAgent ?? session.userAgent,
        },
      });
      return true;
    });
    if (!rotated) return this.handleReuse(session.id, session.userId);

    return { sessionId: session.id, userId: session.userId, refreshToken };
  }

  private async handleReuse(sessionId: string, userId: string): Promise<never> {
    this.logger.warn(`Refresh token reuse detected; revoking session ${sessionId}`);
    await this.revoke(sessionId, 'refresh_token_reuse');
    await this.audit.record({
      action: 'auth.refresh_token_reuse_detected',
      entityType: 'session',
      entityId: sessionId,
      actorId: userId,
    });
    throw new AppException(
      'TOKEN_REUSED',
      'Refresh token was already used. The session has been revoked for safety.',
      HttpStatus.UNAUTHORIZED,
    );
  }

  async isActive(sessionId: string, userId: string): Promise<boolean> {
    const session = await this.prisma.session.findFirst({
      where: { id: sessionId, userId, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true, user: { select: { status: true } } },
    });
    return !!session && session.user.status === 'ACTIVE';
  }

  async revoke(sessionId: string, reason: string, userId?: string): Promise<boolean> {
    const result = await this.prisma.session.updateMany({
      where: { id: sessionId, revokedAt: null, ...(userId ? { userId } : {}) },
      data: { revokedAt: new Date(), revokeReason: reason },
    });
    return result.count > 0;
  }

  async revokeAll(userId: string, reason: string, exceptSessionId?: string): Promise<number> {
    const result = await this.prisma.session.updateMany({
      where: {
        userId,
        revokedAt: null,
        ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}),
      },
      data: { revokedAt: new Date(), revokeReason: reason },
    });
    return result.count;
  }

  list(userId: string) {
    return this.prisma.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastUsedAt: 'desc' },
      select: {
        id: true,
        userAgent: true,
        ip: true,
        createdAt: true,
        lastUsedAt: true,
        expiresAt: true,
      },
    });
  }
}
