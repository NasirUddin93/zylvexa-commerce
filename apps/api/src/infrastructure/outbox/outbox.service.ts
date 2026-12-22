import { Injectable } from '@nestjs/common';
import { type Prisma } from '@prisma/client';
import { type Tx } from '../../database/prisma.service';
import { type OutboxEventType } from './outbox.events';

/**
 * Transactional outbox writer. Call inside the same transaction as the business change:
 * the event is persisted atomically and relayed to BullMQ by the worker after commit.
 * Payloads must not contain secrets, tokens or payment data.
 */
@Injectable()
export class OutboxService {
  async publish(
    tx: Tx,
    type: OutboxEventType,
    payload: Record<string, unknown>,
    tenantId: string | null = null,
  ): Promise<void> {
    await tx.outboxEvent.create({
      data: { type, tenantId, payload: payload as Prisma.InputJsonValue },
    });
  }
}
