import { Injectable } from '@nestjs/common';
import { type Tx } from '../../database/prisma.service';
import { OutboxService } from '../../infrastructure/outbox/outbox.service';

/** ENDING: soon. PAST_DUE: late, but everything works. ENDED: the business can only be viewed. */
export type SubscriptionNotice = 'ENDING' | 'PAST_DUE' | 'ENDED';

/** Emails about the subscription go to every active owner, because only they can pay for it. */
@Injectable()
export class SubscriptionNoticesService {
  constructor(private readonly outbox: OutboxService) {}

  async paid(tx: Tx, tenantId: string, invoiceId: string): Promise<void> {
    await this.publish(tx, tenantId, 'subscription.paid', { invoiceId });
  }

  async notice(tx: Tx, tenantId: string, notice: SubscriptionNotice): Promise<void> {
    await this.publish(tx, tenantId, 'subscription.notice', { notice });
  }

  private async publish(
    tx: Tx,
    tenantId: string,
    type: 'subscription.paid' | 'subscription.notice',
    payload: Record<string, unknown>,
  ): Promise<void> {
    const owners = await tx.tenantMembership.findMany({
      where: {
        tenantId,
        status: 'ACTIVE',
        roles: { some: { role: { name: 'Owner', isSystem: true } } },
      },
      select: { userId: true },
    });
    for (const { userId } of owners) {
      await this.outbox.publish(tx, type, { ...payload, userId }, tenantId);
    }
  }
}
