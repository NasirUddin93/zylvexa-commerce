import { type Prisma } from '@prisma/client';
import {
  type CustomerOrderDto,
  type OrderDto,
  type OrderReturnDto,
  type OrderSummaryDto,
  type OrderTimelineEntryDto,
  type OrderTrackingDto,
  type ShipmentDto,
  type ShipmentTrackingDto,
} from '@zylvexa/contracts';
import { roundMoney } from '@zylvexa/shared-utils';
import { decimalToString, iso } from '../../common/utils/serialize';
import { toAddress } from '../customers/customer.mapper';
import { canCustomerCancel, canPayOnline } from './order-state';
import { needsCheck, refundable, refundDue } from './refund-rules';
import {
  canCustomerReturn,
  canStaffReturn,
  returnableItems,
  returnedQuantity,
  returnValue,
} from './return-rules';
import { isOpenShipment, shipmentNeedsCheck } from './shipment-rules';

/** Stable order: UUID v7 ids follow insertion order. */
const orderBy = { id: 'asc' } as const;

export const returnInclude = {
  items: { orderBy, include: { orderItem: true } },
} satisfies Prisma.OrderReturnInclude;

export const customerOrderInclude = {
  address: true,
  items: { orderBy },
  history: { orderBy },
  attempts: { orderBy: { id: 'desc' }, take: 1 },
  shipments: { orderBy: { id: 'desc' } },
  returns: { orderBy, include: returnInclude },
} satisfies Prisma.OrderInclude;

export const orderInclude = {
  ...customerOrderInclude,
  attempts: { orderBy: { id: 'desc' } },
  payments: { orderBy, include: { payment: { select: { isLive: true } } } },
  refunds: { orderBy },
  customer: { select: { id: true, name: true, email: true, phone: true } },
  warehouse: { select: { name: true } },
} satisfies Prisma.OrderInclude;

type CustomerOrderRow = Prisma.OrderGetPayload<{ include: typeof customerOrderInclude }>;
export type OrderReturnRow = Prisma.OrderReturnGetPayload<{ include: typeof returnInclude }>;
type ShipmentRow = CustomerOrderRow['shipments'][number];
type OrderRow = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

function toSummary(o: CustomerOrderRow): OrderSummaryDto {
  return {
    id: o.id,
    number: o.number,
    status: o.status,
    paymentStatus: o.paymentStatus,
    fulfillmentStatus: o.fulfillmentStatus,
    paymentMethod: o.paymentMethod,
    refundedTotal: decimalToString(o.refundedTotal),
    paymentDueAt:
      o.status === 'PENDING' && o.paymentStatus === 'UNPAID' ? iso(o.paymentDueAt) : null,
    currency: o.currency,
    subtotal: decimalToString(o.subtotal),
    discountTotal: decimalToString(o.discountTotal),
    taxTotal: decimalToString(o.taxTotal),
    deliveryFee: decimalToString(o.deliveryFee),
    total: decimalToString(o.total),
    note: o.note,
    createdAt: o.createdAt.toISOString(),
    // unitCost is left out: neither customers nor sales staff may see it.
    items: o.items.map((i) => ({
      variantId: i.variantId,
      sku: i.sku,
      productName: i.productName,
      variantName: i.variantName,
      quantity: i.quantity,
      unitPrice: decimalToString(i.unitPrice),
      taxRate: decimalToString(i.taxRate),
      subtotal: decimalToString(i.subtotal),
      discountTotal: decimalToString(i.discountTotal),
      taxTotal: decimalToString(i.taxTotal),
    })),
    // Checkout writes the address in the same transaction as the order.
    shippingAddress: toAddress(o.address!),
  };
}

/** Without notes and staff ids, which are internal. */
function toTimeline(history: CustomerOrderRow['history']): OrderTimelineEntryDto[] {
  return history.map((h) => ({ status: h.toStatus, at: h.createdAt.toISOString() }));
}

/** The parcel that customers can follow. A booking that failed or was cancelled is not shown. */
function toTracking(shipments: ShipmentRow[]): ShipmentTrackingDto | null {
  const s = shipments.find(
    ({ status }) =>
      status === 'DELIVERED' ||
      status === 'RETURNED' ||
      (status !== 'BOOKING' && isOpenShipment(status)),
  );
  if (!s) return null;
  const { courierName, trackingNumber, trackingUrl } = s;
  return { courierName, trackingNumber, trackingUrl };
}

export function toShipmentDto(s: ShipmentRow): ShipmentDto {
  return {
    id: s.id,
    courier: s.courier,
    courierName: s.courierName,
    status: s.status,
    reference: s.reference,
    trackingNumber: s.trackingNumber,
    trackingUrl: s.trackingUrl,
    codAmount: decimalToString(s.codAmount),
    courierStatus: s.courierStatus,
    note: s.note,
    needsCheck: shipmentNeedsCheck(s),
    createdAt: s.createdAt.toISOString(),
    updatedAt: s.updatedAt.toISOString(),
  };
}

export function toReturnDto(r: OrderReturnRow, currency: string): OrderReturnDto {
  const value = returnValue(
    r.items.map((i) => ({ quantity: returnedQuantity(r.status, i), item: i.orderItem })),
  );
  return {
    id: r.id,
    number: r.number,
    status: r.status,
    reason: r.reason,
    note: r.note,
    reply: r.reply,
    byCustomer: r.requestedById === null,
    items: r.items.map((i) => ({
      variantId: i.orderItem.variantId,
      productName: i.orderItem.productName,
      variantName: i.orderItem.variantName,
      quantity: i.quantity,
      restocked: i.restockedQuantity,
      discarded: i.discardedQuantity,
    })),
    value: roundMoney(value.toFixed(4), currency),
    createdAt: r.createdAt.toISOString(),
    receivedAt: iso(r.receivedAt),
  };
}

const toReturnable = (o: CustomerOrderRow) =>
  returnableItems(o.items, o.returns).map(({ item, quantity }) => ({
    variantId: item.variantId,
    quantity,
  }));

/** `returnDays`: how long after delivery the store takes goods back. */
export function toCustomerOrderDto(o: CustomerOrderRow, returnDays: number): CustomerOrderDto {
  const latest = o.attempts[0];
  return {
    ...toSummary(o),
    timeline: toTimeline(o.history),
    canCancel: canCustomerCancel(o),
    canPay: canPayOnline(o, latest?.status),
    payment: latest ? { status: latest.status, isTest: !latest.isLive } : null,
    shipment: toTracking(o.shipments),
    // Notes that staff wrote are internal.
    returns: o.returns.map((r) => {
      const { value: _value, byCustomer, note, ...rest } = toReturnDto(r, o.currency);
      return { ...rest, note: byCustomer ? note : null };
    }),
    returnable: canCustomerReturn(o, returnDays) ? toReturnable(o) : [],
  };
}

export function toTrackingDto(
  o: Pick<CustomerOrderRow, 'number' | 'status' | 'createdAt' | 'history' | 'shipments'>,
): OrderTrackingDto {
  return {
    number: o.number,
    status: o.status,
    createdAt: o.createdAt.toISOString(),
    timeline: toTimeline(o.history),
    shipment: toTracking(o.shipments),
  };
}

export function toOrderDto(o: OrderRow): OrderDto {
  return {
    ...toSummary(o),
    customer: o.customer,
    warehouseId: o.warehouseId,
    warehouseName: o.warehouse.name,
    history: o.history.map((h) => ({
      fromStatus: h.fromStatus,
      toStatus: h.toStatus,
      note: h.note,
      changedById: h.changedById,
      isAutomatic: h.isAutomatic,
      createdAt: h.createdAt.toISOString(),
    })),
    payments: o.payments.map((p) => ({
      id: p.id,
      method: p.method,
      amount: decimalToString(p.amount),
      reference: p.reference,
      receivedById: p.receivedById,
      isTest: p.payment?.isLive === false,
      refundable: decimalToString(refundable(p, o.refunds)),
      createdAt: p.createdAt.toISOString(),
    })),
    attempts: o.attempts.map((a) => ({
      id: a.id,
      provider: a.provider,
      status: a.status,
      isTest: !a.isLive,
      amount: decimalToString(a.amount),
      reference: a.reference,
      note: a.note,
      createdAt: a.createdAt.toISOString(),
    })),
    refunds: o.refunds.map((r) => ({
      id: r.id,
      orderPaymentId: r.orderPaymentId,
      orderReturnId: r.orderReturnId,
      channel: r.channel,
      status: r.status,
      amount: decimalToString(r.amount),
      reason: r.reason,
      reference: r.reference,
      note: r.note,
      needsCheck: needsCheck(r),
      createdAt: r.createdAt.toISOString(),
      completedAt: iso(r.completedAt),
    })),
    shipments: o.shipments.map(toShipmentDto),
    returns: o.returns.map((r) => toReturnDto(r, o.currency)).reverse(),
    returnable: canStaffReturn(o.status) ? toReturnable(o) : [],
    refundDue: decimalToString(refundDue(o, o.refunds)),
  };
}
