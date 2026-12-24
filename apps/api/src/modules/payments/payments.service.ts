import { Injectable, Logger } from '@nestjs/common';
import { type Payment, Prisma } from '@prisma/client';
import { type OrderDto, type PaymentStartDto } from '@zylvexa/contracts';
import { compareDecimal } from '@zylvexa/shared-utils';
import { randomBytes } from 'node:crypto';
import { type CustomerContext } from '../../common/context/customer-context';
import { type TenantContext } from '../../common/context/tenant-context';
import { AppException } from '../../common/errors/app.exception';
import { ProviderUnavailableError } from '../../common/errors/provider-unavailable.error';
import { sha256 } from '../../common/utils/crypto';
import { AppConfigService } from '../../config/app-config.service';
import { PrismaService, type Tx } from '../../database/prisma.service';
import { toAddress } from '../customers/customer.mapper';
import { canPayOnline } from '../orders/order-state';
import { OrderWorkflowService } from '../orders/order-workflow.service';
import { OrdersService } from '../orders/orders.service';
import { PaymentAccountsService, paymentUnavailable } from './payment-accounts.service';
import { type ProviderPayment } from './providers/payment-provider';
import { SslcommerzProvider } from './providers/sslcommerz.provider';

/** Reloading a page does not ask the provider again within this time. */
const RECHECK_MS = 3_000;
/** An attempt without a payment page after this time belongs to a request that died. */
const STARTING_MS = 60_000;
/** Fits the `redirect_url` column. */
const MAX_URL_LENGTH = 1000;

/**
 * Online payments. Whatever tells us about a payment (the shopper's browser, a callback or the
 * worker), the answer always comes from the provider itself, and `apply` writes it under the lock
 * of the order. That makes every message safe to repeat, in any order and at the same time.
 */
@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly orders: OrdersService,
    private readonly workflow: OrderWorkflowService,
    private readonly accounts: PaymentAccountsService,
    private readonly provider: SslcommerzProvider,
  ) {}

  // ───────────── Customers ─────────────

  /** Opens the payment page for an order, or returns the one that is still open. */
  async start(
    customer: CustomerContext,
    orderId: string,
    storeHost: string,
  ): Promise<PaymentStartDto> {
    const { tenantId } = customer;
    const account = await this.accounts.forNewPayment(tenantId).catch(this.refuse);
    // The shopper may have paid or failed on the open page already, so ask before using it again.
    const open = await this.prisma.payment.findFirst({
      where: { tenantId, orderId, status: 'PENDING', redirectUrl: { not: null } },
    });
    if (open) await this.check(open).catch(this.refuse);

    const attempt = await this.prisma.transaction(async (tx) => {
      const order = await this.workflow.lock(tx, tenantId, orderId);
      if (order.customerId !== customer.customerId) throw AppException.notFound('Order');
      if (order.paymentStatus !== 'UNPAID') return null;
      const latest = await tx.payment.findFirst({
        where: { tenantId, orderId },
        orderBy: { id: 'desc' },
      });
      if (!canPayOnline(order, latest?.status)) {
        throw AppException.conflict('This order can no longer be paid online');
      }
      if (latest?.status === 'PENDING') {
        if (latest.redirectUrl) return latest;
        if (Date.now() - latest.createdAt.getTime() < STARTING_MS) {
          throw AppException.conflict('The payment page is being opened. Try again in a moment');
        }
        await this.close(tx, latest.id, 'The payment page could not be opened');
      }
      return tx.payment.create({
        data: {
          tenantId,
          orderId,
          provider: account.provider,
          isLive: account.isLive,
          merchantId: account.merchantId,
          // Random, so nobody can guess it. SSLCommerz takes at most 30 characters.
          reference: randomBytes(15).toString('hex'),
          amount: order.total,
          currency: order.currency,
        },
      });
    });
    if (!attempt) return { redirectUrl: null };
    if (attempt.redirectUrl) return { redirectUrl: attempt.redirectUrl };

    const order = await this.prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { address: true, customer: true, items: { select: { quantity: true } } },
    });
    const { protocol } = new URL(this.config.get('APP_PUBLIC_URL'));
    try {
      const redirectUrl = await this.provider.createPayment(account, {
        reference: attempt.reference,
        amount: attempt.amount.toFixed(),
        currency: attempt.currency,
        description: `Order ${order.number}`,
        category: 'Online order',
        itemCount: order.items.reduce((count, i) => count + i.quantity, 0),
        customer: {
          name: order.customer.name,
          email: order.customer.email,
          phone: order.address!.phone,
        },
        address: toAddress(order.address!),
        returnUrl: `${protocol}//${storeHost}/payment/return?order=${orderId}`,
        callbackUrl: `${this.config.get('API_PUBLIC_URL')}/api/v1/webhooks/payments/sslcommerz`,
      });
      if (redirectUrl.length > MAX_URL_LENGTH) {
        throw new ProviderUnavailableError('The address of the payment page is too long');
      }
      const { count } = await this.prisma.payment.updateMany({
        where: { id: attempt.id, status: 'PENDING' },
        data: { redirectUrl },
      });
      if (count === 0) throw AppException.conflict('This order can no longer be paid online');
      return { redirectUrl };
    } catch (err) {
      if (!(err instanceof ProviderUnavailableError)) throw err;
      // Nobody has seen the payment page, so nobody can pay on it.
      await this.prisma.transaction((tx) => this.close(tx, attempt.id, err.message));
      return this.refuse(err);
    }
  }

  /** Asks the provider about a customer's own order, for example after the payment page. */
  async refreshOwn(customer: CustomerContext, orderId: string) {
    const { tenantId, customerId } = customer;
    const attempt = await this.prisma.payment.findFirst({
      where: { tenantId, orderId, order: { customerId } },
      orderBy: { id: 'desc' },
    });
    const recent = attempt?.checkedAt && Date.now() - attempt.checkedAt.getTime() < RECHECK_MS;
    if (attempt && !recent) {
      // The page still shows the order when the provider is down. The worker asks again later.
      await this.check(attempt).catch((err: unknown) => {
        if (!(err instanceof ProviderUnavailableError)) throw err;
        this.logger.warn(`Payment ${attempt.id} could not be checked: ${err.message}`);
      });
    }
    return this.orders.getOwn(customer, orderId);
  }

  // ───────────── Staff ─────────────

  /** Asks the provider about every attempt that did not bring money. */
  async refresh(ctx: TenantContext, orderId: string): Promise<OrderDto> {
    // Also checks access to the order.
    await this.orders.get(ctx, orderId);
    const attempts = await this.prisma.payment.findMany({
      where: { tenantId: ctx.tenantId, orderId, status: { in: ['PENDING', 'FAILED', 'EXPIRED'] } },
    });
    for (const attempt of attempts) {
      await this.check(attempt).catch((err: unknown) => {
        throw err instanceof ProviderUnavailableError ? paymentUnavailable(err.message) : err;
      });
    }
    return this.orders.get(ctx, orderId);
  }

  // ───────────── Provider ─────────────

  /**
   * Handles a message from the provider. The signature only shows that the message is worth
   * looking at: what happened is asked from the provider. Repeated messages change nothing.
   */
  async handleCallback(body: Record<string, unknown>): Promise<void> {
    const reference = this.provider.callbackReference(body);
    const attempt =
      reference !== null && (await this.prisma.payment.findUnique({ where: { reference } }));
    // The same answer for an unknown payment and a wrong signature tells an attacker nothing.
    const refused = AppException.badRequest('Unknown message');
    if (!attempt) throw refused;
    const account = await this.accounts.forPayment(attempt);
    const message = this.provider.readCallback(account, body);
    if (!message || message.reference !== attempt.reference) throw refused;

    const { tenantId, provider, id: paymentId } = attempt;
    await this.prisma.webhookEvent.createMany({
      data: {
        tenantId,
        provider,
        paymentId,
        type: message.type,
        payload: message.payload,
        payloadHash: sha256(JSON.stringify(Object.entries(message.payload).sort())),
      },
      skipDuplicates: true,
    });
    await this.check(attempt);
  }

  /**
   * Asks the provider about one attempt and records the answer. Throws ProviderUnavailableError
   * when there is no answer; then nothing is known and nothing changes.
   */
  async check(attempt: Payment): Promise<void> {
    if (attempt.status === 'SUCCEEDED' || attempt.status === 'REVIEW') return;
    const account = await this.accounts.forPayment(attempt);
    const found = await this.provider.findPayment(account, attempt.reference);
    await this.prisma.transaction((tx) => this.apply(tx, attempt, found));
  }

  private async apply(tx: Tx, { id, tenantId, orderId }: Payment, found: ProviderPayment) {
    const order = await this.workflow.lock(tx, tenantId, orderId);
    // Read again under the lock: the same payment may just have been recorded.
    const attempt = await tx.payment.findUniqueOrThrow({ where: { id } });
    if (attempt.status === 'SUCCEEDED' || attempt.status === 'REVIEW') return;
    const checkedAt = new Date();

    if (found.state === 'OPEN') {
      await tx.payment.update({ where: { id }, data: { checkedAt } });
      return;
    }
    if (found.state === 'NOT_PAID') {
      await tx.payment.update({
        where: { id },
        data:
          attempt.status === 'PENDING'
            ? { status: 'FAILED', note: found.reason, checkedAt }
            : { checkedAt },
      });
      return;
    }

    const details = {
      providerTransactionId: found.transactionId,
      channel: found.channel,
      checkedAt,
    };
    const matches =
      found.reference === attempt.reference &&
      found.currency === attempt.currency &&
      compareDecimal(found.amount, attempt.amount.toFixed()) === 0;
    if (!matches) {
      this.logger.error(`Payment ${id} does not match what the provider received`);
      await tx.payment.update({
        where: { id },
        data: {
          ...details,
          status: 'REVIEW',
          note: `The provider received ${found.amount} ${found.currency}, which is not what was asked for. Check it at the provider`,
        },
      });
      return;
    }

    await tx.payment.update({
      where: { id },
      data: {
        ...details,
        status: 'SUCCEEDED',
        note: found.isRisky
          ? 'The provider marked this payment as risky. Check with the customer before you ship'
          : null,
      },
    });
    const paid = await this.workflow.receive(tx, order, {
      amount: attempt.amount,
      reference: found.transactionId,
      paymentId: id,
    });
    // A risky payment waits for staff. Money for a cancelled order shows up as a refund that is due.
    if (paid.status === 'PENDING' && !found.isRisky) {
      await this.workflow.transition(tx, paid, 'CONFIRMED', 'SYSTEM', 'Paid online');
    }
  }

  /** Gives up on an attempt whose page nobody has seen. */
  private async close(tx: Tx, id: string, note: string): Promise<void> {
    await tx.payment.updateMany({
      where: { id, status: 'PENDING' },
      data: { status: 'FAILED', note: note.slice(0, 500) },
    } satisfies Prisma.PaymentUpdateManyArgs);
  }

  /** Shoppers learn that it does not work, and the log says why. */
  private readonly refuse = (err: unknown): never => {
    if (!(err instanceof ProviderUnavailableError)) throw err;
    this.logger.warn(`Online payment failed to start: ${err.message}`);
    throw paymentUnavailable('Online payment does not work at the moment. Try again later');
  };
}
