import { Injectable } from '@nestjs/common';
import { type SubscriptionInvoiceKind, type SubscriptionPlan } from '@prisma/client';
import {
  BILLING_INTERVALS,
  type BillingInterval,
  type SubscriptionDto,
  type SubscriptionInvoiceDto,
} from '@zylvexa/contracts';
import { subtractDecimal } from '@zylvexa/shared-utils';
import { type TenantContext } from '../../common/context/tenant-context';
import { AppException } from '../../common/errors/app.exception';
import { decimalToString } from '../../common/utils/serialize';
import { AppConfigService } from '../../config/app-config.service';
import { PrismaService, type Tx } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { SslcommerzProvider } from '../payments/providers/sslcommerz.provider';
import { type BillingDetailsInputDto, type ChoosePlanDto } from './dto/subscription.dto';
import {
  EntitlementsService,
  exceededLimits,
  planLimits,
  type Subscription,
  subscriptionInclude,
} from './entitlements.service';
import { SubscriptionPaymentsService } from './subscription-payments.service';
import {
  addDays,
  isReadOnly,
  NEW_INVOICE_DAYS,
  planChange,
  remainingCredit,
  RENEWAL_DAYS,
  subscriptionState,
  toStateDto,
  UPGRADE_INVOICE_DAYS,
} from './subscription-state';
import { planPrice, toInvoiceDto } from './subscription.mapper';

/** The subscription of a business to the platform: its plan, its invoices and how it ends. */
@Injectable()
export class SubscriptionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly entitlements: EntitlementsService,
    private readonly payments: SubscriptionPaymentsService,
    private readonly provider: SslcommerzProvider,
    private readonly audit: AuditService,
  ) {}

  async get({ tenantId }: TenantContext): Promise<SubscriptionDto> {
    const s = await this.prisma.tenantSubscription.findUniqueOrThrow({
      where: { tenantId },
      include: subscriptionInclude,
    });
    const [plans, usage, credit, payment] = await Promise.all([
      this.prisma.subscriptionPlan.findMany({
        where: { OR: [{ isPublic: true }, { id: s.planId }] },
        orderBy: { position: 'asc' },
      }),
      this.entitlements.usage(tenantId),
      this.credit(this.prisma, s),
      this.prisma.subscriptionPayment.findFirst({
        where: {
          tenantId,
          OR: [{ status: 'REVIEW' }, { status: 'PENDING', invoice: { status: 'OPEN' } }],
        },
        // REVIEW sorts after PENDING, and matters more.
        orderBy: { status: 'desc' },
      }),
    ]);
    const account = this.payments.account();
    const { billingName: name, billingPhone: phone, billingAddress, billingCity: city } = s;
    return {
      ...toStateDto(subscriptionState(s)),
      planCode: s.plan.code,
      planName: s.plan.name,
      interval: s.interval,
      cancelAtPeriodEnd: s.cancelAtPeriodEnd,
      next: s.nextPlan && { planName: s.nextPlan.name, interval: s.nextInterval! },
      limits: this.entitlements.limits(s),
      usage,
      currency: s.plan.currency,
      openInvoice: s.invoices[0] ? toInvoiceDto(s.invoices[0]) : null,
      payment: payment ? (payment.status as 'PENDING' | 'REVIEW') : 'NONE',
      billingDetails:
        name && phone && billingAddress && city
          ? { name, phone, address: billingAddress, city }
          : null,
      onlinePayment: account && { isTest: !account.isLive },
      paymentInstructions: this.config.get('BILLING_INSTRUCTIONS') || null,
      plans: plans.map((plan) => ({
        code: plan.code,
        name: plan.name,
        limits: planLimits(plan),
        exceeded: exceededLimits(planLimits(plan), usage),
        offers: BILLING_INTERVALS.map((interval) => {
          const price = planPrice(plan, interval).toFixed();
          const change = this.change(s, plan, interval, credit);
          const less = change === 'UPGRADE' ? credit : '0';
          const paysNow = change === 'PAY' || change === 'UPGRADE';
          return {
            interval,
            price,
            change,
            credit: less,
            total: paysNow ? subtractDecimal(price, less, 2) : '0',
          };
        }),
      })),
    };
  }

  /** Makes an invoice, or notes a change for the end of the period. Safe to repeat. */
  async choose(ctx: TenantContext, dto: ChoosePlanDto): Promise<SubscriptionDto> {
    const { tenantId } = ctx;
    // The open invoice may have been paid in the meantime, and a new choice would replace it.
    await this.payments.refresh(tenantId);
    await this.prisma.transaction(async (tx) => {
      const s = await this.entitlements.lock(tx, tenantId);
      const plan = await tx.subscriptionPlan.findUnique({ where: { code: dto.planCode } });
      if (!plan || (!plan.isPublic && plan.id !== s.planId)) throw AppException.notFound('Plan');
      const { interval } = dto;
      const credit = await this.credit(tx, s);
      const change = this.change(s, plan, interval, credit);
      const exceeded = exceededLimits(
        planLimits(plan),
        await this.entitlements.usage(tenantId, tx),
      );
      if (change !== 'KEEP' && exceeded.length) {
        throw AppException.conflict(
          `This business has more ${exceeded.join(', ')} than ${plan.name} allows. Remove some first`,
          [{ exceeded }],
        );
      }

      const scheduled = change === 'AT_RENEWAL';
      await tx.tenantSubscription.update({
        where: { tenantId },
        data: {
          cancelAtPeriodEnd: false,
          nextPlanId: scheduled ? plan.id : null,
          nextInterval: scheduled ? interval : null,
        },
      });
      const now = new Date();
      if (change === 'PAY') {
        await this.invoice(tx, s, {
          kind: 'NEW',
          plan,
          interval,
          credit: '0',
          dueAt: addDays(now, NEW_INVOICE_DAYS),
        });
      } else if (change === 'UPGRADE') {
        const dueAt = addDays(now, UPGRADE_INVOICE_DAYS);
        await this.invoice(tx, s, { kind: 'UPGRADE', plan, interval, credit, dueAt });
      } else {
        await this.voidOpen(tx, tenantId);
        if (s.periodEnd <= addDays(now, RENEWAL_DAYS)) {
          await this.invoiceRenewal(tx, await this.entitlements.lock(tx, tenantId));
        }
      }
      await this.record(tx, 'plan_chosen', tenantId, { plan: plan.code, interval, change });
    });
    return this.get(ctx);
  }

  /** Everything keeps working until the end of the period. */
  async cancel(ctx: TenantContext): Promise<SubscriptionDto> {
    const { tenantId } = ctx;
    await this.payments.refresh(tenantId);
    await this.prisma.transaction(async (tx) => {
      const s = await this.entitlements.lock(tx, tenantId);
      if (s.cancelAtPeriodEnd) return;
      if (isReadOnly(subscriptionState(s).status)) {
        throw AppException.conflict('The subscription has already ended');
      }
      await this.voidOpen(tx, tenantId);
      await tx.tenantSubscription.update({
        where: { tenantId },
        data: { cancelAtPeriodEnd: true, nextPlanId: null, nextInterval: null },
      });
      await this.record(tx, 'cancelled', tenantId, { periodEnd: s.periodEnd.toISOString() });
    });
    return this.get(ctx);
  }

  /** Takes a cancellation back, as long as the period runs. */
  async resume(ctx: TenantContext): Promise<SubscriptionDto> {
    const { tenantId } = ctx;
    await this.prisma.transaction(async (tx) => {
      const s = await this.entitlements.lock(tx, tenantId);
      if (!s.cancelAtPeriodEnd) return;
      if (isReadOnly(subscriptionState(s).status)) {
        throw AppException.conflict('The subscription has ended. Choose a plan to start again');
      }
      await tx.tenantSubscription.update({
        where: { tenantId },
        data: { cancelAtPeriodEnd: false },
      });
      await this.record(tx, 'resumed', tenantId);
    });
    return this.get(ctx);
  }

  async updateBillingDetails(
    ctx: TenantContext,
    dto: BillingDetailsInputDto,
  ): Promise<SubscriptionDto> {
    const { tenantId } = ctx;
    await this.prisma.transaction(async (tx) => {
      await tx.tenantSubscription.update({
        where: { tenantId },
        data: {
          billingName: dto.name,
          billingPhone: dto.phone,
          billingAddress: dto.address,
          billingCity: dto.city,
        },
      });
      await this.record(tx, 'billing_details_updated', tenantId);
    });
    return this.get(ctx);
  }

  async checkPayment(ctx: TenantContext): Promise<SubscriptionDto> {
    await this.payments.refresh(ctx.tenantId);
    return this.get(ctx);
  }

  async invoices({ tenantId }: TenantContext): Promise<SubscriptionInvoiceDto[]> {
    const rows = await this.prisma.subscriptionInvoice.findMany({
      where: { tenantId, status: { not: 'VOID' } },
      orderBy: { number: 'desc' },
      take: 100,
    });
    return rows.map(toInvoiceDto);
  }

  async getInvoice({ tenantId }: TenantContext, id: string): Promise<SubscriptionInvoiceDto> {
    const row = await this.prisma.subscriptionInvoice.findFirst({ where: { id, tenantId } });
    if (!row) throw AppException.notFound('Invoice');
    return toInvoiceDto(row);
  }

  /** The invoice for the next period, on the plan that was chosen for it. */
  async invoiceRenewal(tx: Tx, s: Subscription): Promise<void> {
    await this.invoice(tx, s, {
      kind: 'RENEWAL',
      plan: s.nextPlan ?? s.plan,
      interval: s.nextInterval ?? s.interval,
      credit: '0',
      dueAt: s.periodEnd,
    });
  }

  /** At most one invoice is open. The same one again stays as it is, with its payment page. */
  private async invoice(
    tx: Tx,
    s: Subscription,
    i: {
      kind: SubscriptionInvoiceKind;
      plan: SubscriptionPlan;
      interval: BillingInterval;
      credit: string;
      dueAt: Date;
    },
  ): Promise<void> {
    const { tenantId } = s;
    const same = s.invoices.some(
      (o) =>
        o.planId === i.plan.id &&
        o.interval === i.interval &&
        (o.kind === 'UPGRADE') === (i.kind === 'UPGRADE') &&
        // A late renewal is still the invoice to pay.
        (o.kind === 'RENEWAL' || o.dueAt > new Date()),
    );
    if (same) return;
    await this.voidOpen(tx, tenantId);
    const price = planPrice(i.plan, i.interval).toFixed();
    await tx.subscriptionInvoice.create({
      data: {
        tenantId,
        kind: i.kind,
        planId: i.plan.id,
        planName: i.plan.name,
        interval: i.interval,
        currency: i.plan.currency,
        price,
        credit: i.credit,
        total: subtractDecimal(price, i.credit),
        dueAt: i.dueAt,
      },
    });
  }

  private async voidOpen(tx: Tx, tenantId: string): Promise<void> {
    await tx.subscriptionInvoice.updateMany({
      where: { tenantId, status: 'OPEN' },
      data: { status: 'VOID' },
    });
  }

  private change(
    s: Subscription,
    plan: SubscriptionPlan,
    interval: BillingInterval,
    credit: string,
  ) {
    return planChange(
      { status: subscriptionState(s).status, position: s.plan.position, interval: s.interval },
      { position: plan.position, interval, price: planPrice(plan, interval).toFixed() },
      credit,
      this.provider.limits.min,
    );
  }

  private async credit(client: Tx | PrismaService, s: Subscription): Promise<string> {
    const now = new Date();
    const paid = await client.subscriptionInvoice.findMany({
      where: {
        tenantId: s.tenantId,
        status: 'PAID',
        periodStart: { gte: s.startedAt },
        periodEnd: { gt: now },
      },
    });
    const periods = paid.map((i) => ({
      price: decimalToString(i.price),
      start: i.periodStart!,
      end: i.periodEnd!,
    }));
    return remainingCredit(periods, now, s.plan.currency);
  }

  private record(tx: Tx, action: string, tenantId: string, metadata = {}): Promise<void> {
    return this.audit.record(
      {
        action: `subscription.${action}`,
        entityType: 'subscription',
        entityId: tenantId,
        metadata,
      },
      tx,
    );
  }
}
