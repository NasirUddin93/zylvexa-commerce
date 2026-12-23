import { type Prisma } from '@prisma/client';
import {
  type GoodsReceiptDto,
  type PurchaseLineDto,
  type PurchaseOrderDto,
  type PurchaseTotalsDto,
  type SupplierReturnDto,
} from '@zylvexa/contracts';
import { decimalToString, iso } from '../../common/utils/serialize';

/** Line order is stable: UUID v7 ids follow insertion order. */
export const withItems = { items: { orderBy: { id: 'asc' } } } as const;

export type OrderWithItems = Prisma.PurchaseOrderGetPayload<{ include: { items: true } }>;
export type ReceiptWithItems = Prisma.GoodsReceiptGetPayload<{ include: { items: true } }>;
export type ReturnWithItems = Prisma.SupplierReturnGetPayload<{ include: { items: true } }>;

interface TotalsRow {
  currency: string;
  subtotal: Prisma.Decimal;
  taxTotal: Prisma.Decimal;
  total: Prisma.Decimal;
}

interface LineRow {
  variantId: string;
  quantity: number;
  unitCost: Prisma.Decimal;
  taxRate: Prisma.Decimal;
  subtotal: Prisma.Decimal;
  taxTotal: Prisma.Decimal;
}

function totals(row: TotalsRow): PurchaseTotalsDto {
  return {
    currency: row.currency,
    subtotal: decimalToString(row.subtotal),
    taxTotal: decimalToString(row.taxTotal),
    total: decimalToString(row.total),
  };
}

function line(row: LineRow): PurchaseLineDto {
  return {
    variantId: row.variantId,
    quantity: row.quantity,
    unitCost: decimalToString(row.unitCost),
    taxRate: decimalToString(row.taxRate),
    subtotal: decimalToString(row.subtotal),
    taxTotal: decimalToString(row.taxTotal),
  };
}

export function toOrderDto(o: OrderWithItems): PurchaseOrderDto {
  return {
    id: o.id,
    number: o.number,
    supplierId: o.supplierId,
    warehouseId: o.warehouseId,
    status: o.status,
    ...totals(o),
    expectedOn: o.expectedOn ? o.expectedOn.toISOString().slice(0, 10) : null,
    note: o.note,
    createdById: o.createdById,
    approvedById: o.approvedById,
    submittedAt: iso(o.submittedAt),
    approvedAt: iso(o.approvedAt),
    completedAt: iso(o.completedAt),
    cancelledAt: iso(o.cancelledAt),
    createdAt: o.createdAt.toISOString(),
    items: o.items.map((i) => ({ ...line(i), receivedQuantity: i.receivedQuantity })),
  };
}

export function toReceiptDto(r: ReceiptWithItems): GoodsReceiptDto {
  return {
    id: r.id,
    number: r.number,
    purchaseOrderId: r.purchaseOrderId,
    supplierId: r.supplierId,
    warehouseId: r.warehouseId,
    supplierReference: r.supplierReference,
    ...totals(r),
    note: r.note,
    receivedById: r.receivedById,
    createdAt: r.createdAt.toISOString(),
    items: r.items.map((i) => ({ ...line(i), returnedQuantity: i.returnedQuantity })),
  };
}

export function toReturnDto(r: ReturnWithItems): SupplierReturnDto {
  return {
    id: r.id,
    number: r.number,
    goodsReceiptId: r.goodsReceiptId,
    supplierId: r.supplierId,
    warehouseId: r.warehouseId,
    reason: r.reason,
    ...totals(r),
    note: r.note,
    createdById: r.createdById,
    createdAt: r.createdAt.toISOString(),
    items: r.items.map(line),
  };
}
