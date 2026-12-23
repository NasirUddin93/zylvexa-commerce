import { type Prisma } from '@prisma/client';
import {
  type CustomerOrderDto,
  type OrderDto,
  type OrderSummaryDto,
  type OrderTimelineEntryDto,
  type OrderTrackingDto,
} from '@zylvexa/contracts';
import { decimalToString } from '../../common/utils/serialize';
import { toAddress } from '../customers/customer.mapper';
import { canCustomerCancel } from './order-state';

/** Stable order: UUID v7 ids follow insertion order. */
const orderBy = { id: 'asc' } as const;

export const customerOrderInclude = {
  address: true,
  items: { orderBy },
  history: { orderBy },
} satisfies Prisma.OrderInclude;

export const orderInclude = {
  ...customerOrderInclude,
  payments: { orderBy },
  customer: { select: { id: true, name: true, email: true, phone: true } },
  warehouse: { select: { name: true } },
} satisfies Prisma.OrderInclude;

type CustomerOrderRow = Prisma.OrderGetPayload<{ include: typeof customerOrderInclude }>;
type OrderRow = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

function toSummary(o: CustomerOrderRow): OrderSummaryDto {
  return {
    id: o.id,
    number: o.number,
    status: o.status,
    paymentStatus: o.paymentStatus,
    fulfillmentStatus: o.fulfillmentStatus,
    paymentMethod: o.paymentMethod,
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

export function toCustomerOrderDto(o: CustomerOrderRow): CustomerOrderDto {
  return {
    ...toSummary(o),
    timeline: toTimeline(o.history),
    canCancel: canCustomerCancel(o.status),
  };
}

export function toTrackingDto(
  o: Pick<CustomerOrderRow, 'number' | 'status' | 'createdAt' | 'history'>,
): OrderTrackingDto {
  return {
    number: o.number,
    status: o.status,
    createdAt: o.createdAt.toISOString(),
    timeline: toTimeline(o.history),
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
      createdAt: h.createdAt.toISOString(),
    })),
    payments: o.payments.map((p) => ({
      id: p.id,
      method: p.method,
      amount: decimalToString(p.amount),
      reference: p.reference,
      receivedById: p.receivedById,
      createdAt: p.createdAt.toISOString(),
    })),
  };
}
