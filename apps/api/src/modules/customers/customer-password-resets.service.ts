import { HttpStatus, Injectable } from '@nestjs/common';
import { AppException } from '../../common/errors/app.exception';
import { randomToken, sha256 } from '../../common/utils/crypto';
import { PrismaService, type Tx } from '../../database/prisma.service';

const TTL_MS = 30 * 60 * 1000;

/**
 * Links with which customers choose a new password. The worker makes the token when it sends the
 * email, so the raw token is never in the outbox or the queue.
 */
@Injectable()
export class CustomerPasswordResetsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Replaces the customer's earlier link. */
  async issue(tenantId: string, customerId: string): Promise<string> {
    const token = randomToken(32);
    const data = { tokenHash: sha256(token), expiresAt: new Date(Date.now() + TTL_MS) };
    await this.prisma.customerPasswordReset.upsert({
      where: { tenantId_customerId: { tenantId, customerId } },
      create: { tenantId, customerId, ...data },
      update: data,
    });
    return token;
  }

  /** Uses up the link and returns its customer. A link works once, and only at its own store. */
  async consume(tx: Tx, tenantId: string, token: string): Promise<string> {
    const where = {
      tokenHash: sha256(token),
      tenantId,
      expiresAt: { gt: new Date() },
      customer: { status: 'ACTIVE' as const },
    };
    const found = await tx.customerPasswordReset.findFirst({ where });
    // Of two simultaneous requests only one deletes the row.
    if (!found || (await tx.customerPasswordReset.deleteMany({ where })).count === 0) {
      throw new AppException(
        'TOKEN_INVALID',
        'This link is invalid or has expired',
        HttpStatus.BAD_REQUEST,
      );
    }
    return found.customerId;
  }

  async revoke(tx: Tx, tenantId: string, customerId: string): Promise<void> {
    await tx.customerPasswordReset.deleteMany({ where: { tenantId, customerId } });
  }
}
