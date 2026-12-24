import { type Prisma, type SubscriptionInvoice, type SubscriptionPlan } from '@prisma/client';
import { type BillingInterval, type SubscriptionInvoiceDto } from '@zylvexa/contracts';
import { decimalToString } from '../../common/utils/serialize';

export const invoiceNumber = (n: number) => `SUB-${String(n).padStart(6, '0')}`;

export const planPrice = (p: SubscriptionPlan, interval: BillingInterval): Prisma.Decimal =>
  interval === 'YEAR' ? p.yearlyPrice : p.monthlyPrice;

export function toInvoiceDto(i: SubscriptionInvoice): SubscriptionInvoiceDto {
  return {
    id: i.id,
    number: invoiceNumber(i.number),
    status: i.status,
    kind: i.kind,
    planName: i.planName,
    interval: i.interval,
    price: decimalToString(i.price),
    credit: decimalToString(i.credit),
    total: decimalToString(i.total),
    currency: i.currency,
    dueAt: i.dueAt.toISOString(),
    periodStart: i.periodStart?.toISOString() ?? null,
    periodEnd: i.periodEnd?.toISOString() ?? null,
    paidAt: i.paidAt?.toISOString() ?? null,
    billedTo: i.billedTo,
    createdAt: i.createdAt.toISOString(),
  };
}
