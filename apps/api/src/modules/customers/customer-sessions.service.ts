import { Injectable } from '@nestjs/common';
import { type CustomerContext } from '../../common/context/customer-context';
import { randomToken, sha256 } from '../../common/utils/crypto';
import { AppConfigService } from '../../config/app-config.service';
import { PrismaService, type Tx } from '../../database/prisma.service';

/**
 * Customer sessions: one opaque token per device, looked up on every request (ADR 0007). Only
 * its hash is stored, and deleting the row ends the session at once.
 */
@Injectable()
export class CustomerSessionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
  ) {}

  async create(tenantId: string, customerId: string): Promise<{ token: string; expiresAt: Date }> {
    const token = randomToken(32);
    const expiresAt = new Date(
      Date.now() + this.config.get('REFRESH_TOKEN_TTL_DAYS') * 24 * 3600 * 1000,
    );
    await this.prisma.$transaction([
      this.prisma.customerSession.deleteMany({
        where: { tenantId, customerId, expiresAt: { lt: new Date() } },
      }),
      this.prisma.customerSession.create({
        data: { tenantId, customerId, tokenHash: sha256(token), expiresAt },
      }),
    ]);
    return { token, expiresAt };
  }

  /** The session behind a token, if it belongs to this tenant and the customer may use it. */
  async resolve(
    tenantId: string,
    token: string,
  ): Promise<Pick<CustomerContext, 'customerId' | 'sessionId'> | null> {
    const session = await this.prisma.customerSession.findFirst({
      where: {
        tokenHash: sha256(token),
        tenantId,
        expiresAt: { gt: new Date() },
        customer: { status: 'ACTIVE' },
      },
      select: { id: true, customerId: true },
    });
    return session && { customerId: session.customerId, sessionId: session.id };
  }

  async revoke({ tenantId, customerId, sessionId }: CustomerContext): Promise<void> {
    await this.prisma.customerSession.deleteMany({
      where: { id: sessionId, tenantId, customerId },
    });
  }

  async revokeAll(
    tx: Tx,
    tenantId: string,
    customerId: string,
    exceptSessionId?: string,
  ): Promise<void> {
    await tx.customerSession.deleteMany({
      where: { tenantId, customerId, id: { not: exceptSessionId } },
    });
  }
}
