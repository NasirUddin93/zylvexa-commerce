import { Injectable, Logger } from '@nestjs/common';
import { type SubscriptionInvoice, type SubscriptionPayment } from '@prisma/client';
import { type PaymentStartDto } from '@zylvexa/contracts';
import { compareDecimal } from '@zylvexa/shared-utils';
import { randomBytes } from 'node:crypto';
import { type TenantContext } from '../../common/context/tenant-context';
import { AppException } from '../../common/errors/app.exception';
import { ProviderUnavailableError } from '../../common/errors/provider-unavailable.error';
import { AppConfigService } from '../../config/app-config.service';
import { PrismaService, type Tx } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { paymentUnavailable } from '../payments/payment-accounts.service';
import { type MerchantAccount } from '../payments/providers/payment-provider';
import { SslcommerzProvider } from '../payments/providers/sslcommerz.provider';
import { EntitlementsService, type Subscription } from './entitlements.service';
import { SubscriptionNoticesService } from './subscription-notices.service';
import { addInterval, isReadOnly, subscriptionState } from './subscription-state';
import { invoiceNumber } from './subscription.mapper';

/** An attempt without a payment page after this time belongs to a request that died. */
const STARTING_MS = 60_000;
const DAY_MS = 24 * 3600 * 1000;

/**
 * Businesses pay the platform, on the platform's own merchant account. It works like the online
 * payment of orders: whoever tells us about a payment, the answer comes from the provider, and it is
 * written under the lock of the subscription. So every message is safe to repeat.
 */
@Injectable()
export class SubscriptionPaymentsService {
  private readonly logger = new Logger(SubscriptionPaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly provider: SslcommerzProvider,
    private readonly entitlements: EntitlementsService,
    private readonly notices: SubscriptionNoticesService,
    private readonly audit: AuditService,
  ) {}

  /** The platform's merchant account, or null when it takes no online payments. */
  account(): MerchantAccount | null {
    const merchantId = this.config.get('BILLING_SSLCOMMERZ_STORE_ID');
    const secret = this.config.get('BILLING_SSLCOMMERZ_PASSWORD');
    if (!merchantId || !secret) return null;
    const isLive = this.config.get('BILLING_SSLCOMMERZ_LIVE');
    return { provider: 'SSLCOMMERZ', isLive, merchantId, secret };
  }

  /** Opens the payment page of an invoice, or returns the one that is still open. */
  async start(ctx: TenantContext, invoiceId: string): Promise<PaymentStartDto> {
    const { tenantId } = ctx;
    const account = this.account();
    if (!account) throw paymentUnavailable('Subscriptions cannot be paid online at the moment');
    // It may have been paid on the open page already.
    const open = await this.prisma.subscriptionPayment.findFirst({
      where: { tenantId, invoiceId, status: 'PENDING', redirectUrl: { not: null } },
    });
    if (open) await this.check(open).catch(this.refuse);

    const started = await this.prisma.transaction(async (tx) => {
      const subscription = await this.entitlements.lock(tx, tenantId);
      const invoice = await tx.subscriptionInvoice.findFirst({
        where: { id: invoiceId, tenantId },
      });
      if (!invoice) throw AppException.notFound('Invoice');
      if (invoice.status === 'PAID') return null;
      if (invoice.status === 'VOID') {
        throw AppException.conflict('This invoice was replaced. Choose a plan again');
      }
      if (
        await tx.subscriptionPayment.count({ where: { tenantId, invoiceId, status: 'REVIEW' } })
      ) {
        throw AppException.conflict('A payment for this invoice is being checked by Zylvexa');
      }
      const { billingName: name, billingPhone: phone } = subscription;
      const { billingAddress: line1, billingCity: city } = subscription;
      if (!name || !phone || !line1 || !city) {
        throw AppException.badRequest('Add your billing details first');
      }
      const billing = {
        name,
        phone,
        address: { line1, city, postalCode: null, countryCode: 'BD' },
      };
      const pending = await tx.subscriptionPayment.findFirst({
        where: { tenantId, invoiceId, status: 'PENDING' },
      });
      if (pending?.redirectUrl) return { attempt: pending, invoice, billing };
      if (pending) {
        if (Date.now() - pending.createdAt.getTime() < STARTING_MS) {
          throw AppException.conflict('The payment page is being opened. Try again in a moment');
        }
        await this.fail(tx, pending.id, 'The payment page could not be opened');
      }
      const attempt = await tx.subscriptionPayment.create({
        data: {
          tenantId,
          invoiceId,
          provider: account.provider,
          isLive: account.isLive,
          merchantId: account.merchantId,
          reference: randomBytes(15).toString('hex'),
          amount: invoice.total,
          currency: invoice.currency,
        },
      });
      return { attempt, invoice, billing };
    });
    if (!started) return { redirectUrl: null };
    const { attempt, invoice, billing } = started;
    if (attempt.redirectUrl) return { redirectUrl: attempt.redirectUrl };

    const { email } = await this.prisma.user.findUniqueOrThrow({ where: { id: ctx.userId } });
    try {
      const redirectUrl = await this.provider.createPayment(account, {
        reference: attempt.reference,
        amount: attempt.amount.toFixed(),
        currency: attempt.currency,
        description: `Zylvexa ${invoice.planName}, invoice ${invoiceNumber(invoice.number)}`,
        category: 'Subscription',
        itemCount: 1,
        customer: { name: billing.name, email, phone: billing.phone },
        address: billing.address,
        returnUrl: `${this.config.get('APP_PUBLIC_URL')}/subscription/return`,
        callbackUrl: `${this.config.get('API_PUBLIC_URL')}/api/v1/webhooks/subscriptions/sslcommerz`,
      });
      await this.prisma.subscriptionPayment.update({
        where: { id: attempt.id },
        data: { redirectUrl },
      });
      return { redirectUrl };
    } catch (err) {
      if (!(err instanceof ProviderUnavailableError)) throw err;
      // Nobody has seen the payment page, so nobody can pay on it.
      await this.prisma.transaction((tx) => this.fail(tx, attempt.id, err.message));
      return this.refuse(err);
    }
  }

  /** Asks the provider about every recent attempt of a business. Silent when it does not answer. */
  async refresh(tenantId: string): Promise<void> {
    const attempts = await this.prisma.subscriptionPayment.findMany({
      where: {
        tenantId,
        status: { in: ['PENDING', 'FAILED'] },
        redirectUrl: { not: null },
        createdAt: { gt: new Date(Date.now() - DAY_MS) },
      },
    });
    for (const attempt of attempts) {
      try {
        await this.check(attempt);
      } catch (err) {
        if (!(err instanceof ProviderUnavailableError)) throw err;
        this.logger.warn(`Subscription payment ${attempt.id} not checked: ${err.message}`);
      }
    }
  }

  /** The signature only shows that a message is worth looking at. */
  async handleCallback(body: Record<string, unknown>): Promise<void> {
    const reference = this.provider.callbackReference(body);
    const attempt =
      reference !== null &&
      (await this.prisma.subscriptionPayment.findUnique({ where: { reference } }));
    const account = this.account();
    const message = attempt && account && this.provider.readCallback(account, body);
    if (!message || message.reference !== attempt.reference) {
      throw AppException.badRequest('Unknown message');
    }
    await this.check(attempt);
  }

  /** Throws ProviderUnavailableError when there is no answer; then nothing changes. */
  async check(attempt: SubscriptionPayment): Promise<void> {
    if (attempt.status === 'SUCCEEDED' || attempt.status === 'REVIEW') return;
    const account = this.account();
    if (
      !account ||
      account.merchantId !== attempt.merchantId ||
      account.isLive !== attempt.isLive
    ) {
      throw new ProviderUnavailableError('This payment was made on another merchant account');
    }
    const found = await this.provider.findPayment(account, attempt.reference);
    await this.prisma.transaction(async (tx) => {
      const subscription = await this.entitlements.lock(tx, attempt.tenantId);
      // Read again under the lock: the same payment may just have been recorded.
      const current = await tx.subscriptionPayment.findUniqueOrThrow({
        where: { id: attempt.id },
        include: { invoice: true },
      });
      if (current.status === 'SUCCEEDED' || current.status === 'REVIEW') return;
      const update = (data: Partial<SubscriptionPayment>) =>
        tx.subscriptionPayment.update({
          where: { id: attempt.id },
          data: { ...data, checkedAt: new Date() },
        });
      if (found.state === 'OPEN') return void (await update({}));
      if (found.state === 'NOT_PAID') {
        await update(current.status === 'PENDING' ? { status: 'FAILED', note: found.reason } : {});
        return;
      }
      const details = { providerTransactionId: found.transactionId, channel: found.channel };
      const { invoice } = current;
      const matches =
        found.reference === current.reference &&
        found.currency === current.currency &&
        compareDecimal(found.amount, current.amount.toFixed()) === 0;
      if (!matches || invoice.status !== 'OPEN') {
        const note = matches
          ? `The invoice was no longer open (${invoice.status}). Send the money back, or apply it by hand`
          : `The provider received ${found.amount} ${found.currency}, which is not what was asked for`;
        this.logger.error(`Subscription payment ${attempt.id} needs a person: ${note}`);
        await update({ ...details, status: 'REVIEW', note });
        return;
      }
      await update({ ...details, status: 'SUCCEEDED', note: null });
      await this.settle(tx, subscription, invoice);
    });
  }

  /** Records money that came another way, such as a bank transfer. For the platform's own staff. */
  async recordManual(number: number, reference: string): Promise<SubscriptionInvoice> {
    const found = await this.prisma.subscriptionInvoice.findUnique({ where: { number } });
    if (!found) throw AppException.notFound('Invoice');
    return this.prisma.transaction(async (tx) => {
      const subscription = await this.entitlements.lock(tx, found.tenantId);
      const invoice = await tx.subscriptionInvoice.findUniqueOrThrow({ where: { number } });
      if (invoice.status !== 'OPEN') {
        throw AppException.conflict(`Invoice ${invoiceNumber(number)} is ${invoice.status}`);
      }
      await tx.subscriptionPayment.create({
        data: {
          tenantId: invoice.tenantId,
          invoiceId: invoice.id,
          reference,
          status: 'SUCCEEDED',
          amount: invoice.total,
          currency: invoice.currency,
          note: 'Recorded by hand',
        },
      });
      return this.settle(tx, subscription, invoice);
    });
  }

  /** The invoice is paid: gives the business the time and the plan it bought. */
  private async settle(tx: Tx, s: Subscription, invoice: SubscriptionInvoice) {
    const { tenantId, planId, interval } = invoice;
    const now = new Date();
    // Days that are left, and late days in which everything worked, belong to the running period.
    const continues = invoice.kind !== 'UPGRADE' && !isReadOnly(subscriptionState(s, now).status);
    const periodStart = continues ? s.periodEnd : now;
    const periodEnd = addInterval(periodStart, interval);
    await tx.tenantSubscription.update({
      where: { tenantId },
      data: {
        planId,
        interval,
        isTrial: false,
        startedAt: continues && !s.isTrial ? undefined : periodStart,
        periodEnd,
        cancelAtPeriodEnd: false,
        nextPlanId: null,
        nextInterval: null,
        lastNotice: null,
      },
    });
    const { billingName, billingAddress, billingCity, billingPhone } = s;
    const billedTo = [billingName, billingAddress, billingCity, billingPhone].filter(Boolean);
    const paid = await tx.subscriptionInvoice.update({
      where: { id: invoice.id },
      data: {
        status: 'PAID',
        paidAt: now,
        periodStart,
        periodEnd,
        billedTo: billedTo.join('\n') || null,
      },
    });
    await this.audit.record(
      {
        action: 'subscription.paid',
        entityType: 'subscription_invoice',
        entityId: invoice.id,
        tenantId,
        metadata: {
          number: invoiceNumber(invoice.number),
          plan: invoice.planName,
          interval,
          total: invoice.total.toFixed(),
          periodEnd: periodEnd.toISOString(),
        },
      },
      tx,
    );
    await this.notices.paid(tx, tenantId, invoice.id);
    return paid;
  }

  private async fail(tx: Tx, id: string, note: string): Promise<void> {
    await tx.subscriptionPayment.updateMany({
      where: { id, status: 'PENDING' },
      data: { status: 'FAILED', note: note.slice(0, 500) },
    });
  }

  private readonly refuse = (err: unknown): never => {
    if (!(err instanceof ProviderUnavailableError)) throw err;
    this.logger.warn(`Subscription payment failed to start: ${err.message}`);
    throw paymentUnavailable('Online payment does not work at the moment. Try again later');
  };
}
