import { Injectable, Logger } from '@nestjs/common';
import { type Order, Prisma, type Refund } from '@prisma/client';
import { type OrderDto } from '@zylvexa/contracts';
import { type TenantContext } from '../../common/context/tenant-context';
import { AppException } from '../../common/errors/app.exception';
import { ProviderUnavailableError } from '../../common/errors/provider-unavailable.error';
import { assertMoney } from '../../common/utils/money';
import { decimalToString } from '../../common/utils/serialize';
import { PrismaService, type Tx } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { OrderWorkflowService } from '../orders/order-workflow.service';
import { OrdersService } from '../orders/orders.service';
import { needsCheck, refundable } from '../orders/refund-rules';
import { type CreateRefundDto, type ResolveRefundDto } from './dto/payment.dto';
import { PaymentAccountsService } from './payment-accounts.service';
import { type MerchantAccount, type ProviderRefund } from './providers/payment-provider';
import { SslcommerzProvider } from './providers/sslcommerz.provider';

/**
 * Money that goes back to customers. A refund at the provider is saved before it is requested, and
 * it counts against the payment from then on. So a crash or a lost answer can leave a refund to
 * look up, but never sends money twice.
 */
@Injectable()
export class RefundsService {
  private readonly logger = new Logger(RefundsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: OrdersService,
    private readonly workflow: OrderWorkflowService,
    private readonly accounts: PaymentAccountsService,
    private readonly provider: SslcommerzProvider,
    private readonly audit: AuditService,
  ) {}

  async create(ctx: TenantContext, orderId: string, dto: CreateRefundDto): Promise<OrderDto> {
    const { tenantId, userId } = ctx;
    // Asked for first, so an unusable account is reported before anything is saved.
    const account = dto.channel === 'PROVIDER' ? await this.accountOf(ctx, orderId, dto) : null;
    let created: Refund | null = null;
    await this.orders.staffChange(ctx, orderId, async (tx, order) => {
      const payment = await tx.orderPayment.findFirst({
        where: { id: dto.orderPaymentId, tenantId, orderId },
      });
      if (!payment) throw AppException.notFound('Payment');
      if (dto.orderReturnId) {
        const found = await tx.orderReturn.count({
          where: {
            id: dto.orderReturnId,
            tenantId,
            orderId,
            status: { notIn: ['REJECTED', 'CANCELLED'] },
          },
        });
        if (!found) throw AppException.notFound('Return');
      }
      const amount = new Prisma.Decimal(assertMoney(dto.amount, order.currency));
      if (amount.lte(0)) throw AppException.badRequest('Enter an amount above zero');
      const left = refundable(payment, await tx.refund.findMany({ where: { tenantId, orderId } }));
      if (amount.gt(left)) {
        throw AppException.conflict('The refund is larger than what is left of this payment', [
          { refundable: decimalToString(left) },
        ]);
      }
      const manual = dto.channel === 'MANUAL';
      created = await tx.refund.create({
        data: {
          tenantId,
          orderId,
          orderPaymentId: payment.id,
          orderReturnId: dto.orderReturnId,
          channel: dto.channel,
          amount,
          reason: dto.reason,
          reference: manual ? dto.reference : undefined,
          requestedById: userId,
          ...(manual ? { status: 'SUCCEEDED', completedAt: new Date() } : {}),
        },
      });
      if (manual) await this.workflow.refunded(tx, order, created);
      else {
        await this.audit.record(
          {
            action: 'order.refund_requested',
            entityType: 'order',
            entityId: orderId,
            tenantId,
            metadata: {
              number: order.number,
              refundId: created.id,
              currency: order.currency,
              amount: decimalToString(amount),
            },
          },
          tx,
        );
      }
    });
    if (account) await this.request(account.merchant, account.transactionId, created!);
    return this.orders.get(ctx, orderId);
  }

  /** Records what staff found at the provider about a refund without a clear answer. */
  resolve(
    ctx: TenantContext,
    orderId: string,
    refundId: string,
    dto: ResolveRefundDto,
  ): Promise<OrderDto> {
    return this.orders.staffChange(ctx, orderId, async (tx, order) => {
      const refund = await tx.refund.findFirst({
        where: { id: refundId, tenantId: ctx.tenantId, orderId },
      });
      if (!refund) throw AppException.notFound('Refund');
      if (!needsCheck(refund)) {
        throw AppException.conflict('The result of this refund is known or still on its way');
      }
      await this.audit.record(
        {
          action: 'order.refund_resolved',
          entityType: 'order',
          entityId: orderId,
          tenantId: ctx.tenantId,
          metadata: { number: order.number, refundId, ...dto },
        },
        tx,
      );
      await this.settle(tx, order, refund, dto.succeeded, dto.note);
    });
  }

  /** Asks the provider how a refund is going. Throws when there is no answer. */
  async check(refund: Refund): Promise<void> {
    if (refund.status !== 'PENDING' || !refund.reference) return;
    const payment = await this.prisma.payment.findFirstOrThrow({
      where: { tenantId: refund.tenantId, received: { id: refund.orderPaymentId } },
    });
    const account = await this.accounts.forPayment(payment);
    await this.save(refund, await this.provider.findRefund(account, refund.reference));
  }

  /** The merchant account and transaction that brought the money. */
  private async accountOf(ctx: TenantContext, orderId: string, dto: CreateRefundDto) {
    const payment = await this.prisma.payment.findFirst({
      where: { tenantId: ctx.tenantId, orderId, received: { id: dto.orderPaymentId } },
    });
    if (!payment) {
      throw AppException.badRequest('Only online payments can be refunded through the provider');
    }
    try {
      const merchant = await this.accounts.forPayment(payment);
      return { merchant, transactionId: payment.providerTransactionId! };
    } catch (err) {
      if (!(err instanceof ProviderUnavailableError)) throw err;
      throw AppException.conflict(err.message);
    }
  }

  private async request(
    account: MerchantAccount,
    transactionId: string,
    refund: Refund,
  ): Promise<void> {
    let answer: ProviderRefund;
    try {
      answer = await this.provider.refund(account, {
        transactionId,
        amount: refund.amount.toFixed(),
        reason: refund.reason,
        // Ours, so staff can find the refund at the provider. At most 30 characters.
        reference: refund.id.replaceAll('-', '').slice(-30),
      });
    } catch (err) {
      // Whatever went wrong, the money may be on its way. The refund stays pending for staff.
      const known = err instanceof ProviderUnavailableError;
      this.logger.error(`Refund ${refund.id} got no clear answer`, known ? err.message : err);
      await this.prisma.refund.updateMany({
        where: { id: refund.id, status: 'PENDING' },
        data: {
          note: known ? err.message : 'The request was interrupted',
          checkedAt: new Date(),
        },
      });
      return;
    }
    await this.save(refund, answer);
  }

  private async save(refund: Refund, answer: ProviderRefund): Promise<void> {
    await this.prisma.transaction(async (tx) => {
      const order = await this.workflow.lock(tx, refund.tenantId, refund.orderId);
      const current = await tx.refund.findUniqueOrThrow({ where: { id: refund.id } });
      if (current.status !== 'PENDING') return;
      if (answer.state === 'PENDING') {
        await tx.refund.update({
          where: { id: refund.id },
          data: { reference: answer.refundId, checkedAt: new Date() },
        });
        return;
      }
      const reason = answer.state === 'FAILED' ? answer.reason : undefined;
      await this.settle(tx, order, current, answer.state === 'SUCCEEDED', reason);
    });
  }

  /** The caller has locked the order and seen that the refund is pending. */
  private async settle(tx: Tx, order: Order, refund: Refund, succeeded: boolean, note?: string) {
    const now = new Date();
    await tx.refund.update({
      where: { id: refund.id },
      data: {
        status: succeeded ? 'SUCCEEDED' : 'FAILED',
        note,
        checkedAt: now,
        completedAt: now,
      },
    });
    if (succeeded) await this.workflow.refunded(tx, order, refund);
  }
}
