import { type Prisma } from '@prisma/client';
import {
  type GoodsReceiptDto,
  type PurchaseLineDto,
  type PurchaseOrderDto,
  type PurchaseTotalsDto,
  type SupplierReturnDto,
} from '@zylvexa/contracts';
import { decimalToString, iso } from '../../common/utils/serialize';

const variant = {
  select: { sku: true, name: true, product: { select: { name: true } } },
} as const;
const names = {
  supplier: { select: { name: true } },
  warehouse: { select: { name: true } },
} as const;
/** Stable line order: UUID v7 ids follow insertion order. */
const orderBy = { id: 'asc' } as const;

export const orderInclude = {
  ...names,
  items: { orderBy, include: { variant } },
} satisfies Prisma.PurchaseOrderInclude;

export const receiptInclude = {
  ...names,
  purchaseOrder: { select: { number: true } },
  items: { orderBy, include: { variant } },
} satisfies Prisma.GoodsReceiptInclude;

export const returnInclude = {
  ...names,
  goodsReceipt: { select: { number: true, purchaseOrderId: true } },
  items: { orderBy, include: { goodsReceiptItem: { select: { variant } } } },
} satisfies Prisma.SupplierReturnInclude;

export type OrderRow = Prisma.PurchaseOrderGetPayload<{ include: typeof orderInclude }>;
export type ReceiptRow = Prisma.GoodsReceiptGetPayload<{ include: typeof receiptInclude }>;
export type ReturnRow = Prisma.SupplierReturnGetPayload<{ include: typeof returnInclude }>;

interface VariantNames {
  sku: string;
  name: string;
  product: { name: string };
}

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

function line(row: LineRow, v: VariantNames): PurchaseLineDto {
  return {
    variantId: row.variantId,
    sku: v.sku,
    productName: v.product.name,
    variantName: v.name,
    quantity: row.quantity,
    unitCost: decimalToString(row.unitCost),
    taxRate: decimalToString(row.taxRate),
    subtotal: decimalToString(row.subtotal),
    taxTotal: decimalToString(row.taxTotal),
  };
}

export function toOrderDto(o: OrderRow): PurchaseOrderDto {
  return {
    id: o.id,
    number: o.number,
    supplierId: o.supplierId,
    supplierName: o.supplier.name,
    warehouseId: o.warehouseId,
    warehouseName: o.warehouse.name,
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
    items: o.items.map((i) => ({ ...line(i, i.variant), receivedQuantity: i.receivedQuantity })),
  };
}

export function toReceiptDto(r: ReceiptRow): GoodsReceiptDto {
  return {
    id: r.id,
    number: r.number,
    purchaseOrderId: r.purchaseOrderId,
    purchaseOrderNumber: r.purchaseOrder.number,
    supplierId: r.supplierId,
    supplierName: r.supplier.name,
    warehouseId: r.warehouseId,
    warehouseName: r.warehouse.name,
    supplierReference: r.supplierReference,
    ...totals(r),
    note: r.note,
    receivedById: r.receivedById,
    createdAt: r.createdAt.toISOString(),
    items: r.items.map((i) => ({ ...line(i, i.variant), returnedQuantity: i.returnedQuantity })),
  };
}

export function toReturnDto(r: ReturnRow): SupplierReturnDto {
  return {
    id: r.id,
    number: r.number,
    goodsReceiptId: r.goodsReceiptId,
    goodsReceiptNumber: r.goodsReceipt.number,
    purchaseOrderId: r.goodsReceipt.purchaseOrderId,
    supplierId: r.supplierId,
    supplierName: r.supplier.name,
    warehouseId: r.warehouseId,
    warehouseName: r.warehouse.name,
    reason: r.reason,
    ...totals(r),
    note: r.note,
    createdById: r.createdById,
    createdAt: r.createdAt.toISOString(),
    items: r.items.map((i) => line(i, i.goodsReceiptItem.variant)),
  };
}
