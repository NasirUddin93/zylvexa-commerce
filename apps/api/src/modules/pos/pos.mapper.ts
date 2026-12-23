import { Prisma } from '@prisma/client';
import {
  type PosPaymentMethod,
  type PosPaymentTotalDto,
  type PosSaleDto,
  type PosSalesTotalsDto,
  type PosSessionDto,
  type PosTerminalDto,
} from '@zylvexa/contracts';
import { decimalToString, iso } from '../../common/utils/serialize';

/** Stable line order: UUID v7 ids follow insertion order. */
const orderBy = { id: 'asc' } as const;

export const terminalInclude = {
  warehouse: { select: { name: true, branchId: true } },
  sessions: {
    where: { status: 'OPEN' },
    select: { id: true, number: true, cashierName: true },
    take: 1,
  },
} satisfies Prisma.PosTerminalInclude;

export const sessionInclude = {
  terminal: { select: { name: true, code: true } },
  warehouse: { select: { name: true } },
} satisfies Prisma.PosSessionInclude;

export const saleInclude = {
  session: {
    select: {
      number: true,
      terminalId: true,
      cashierId: true,
      cashierName: true,
      terminal: { select: { name: true } },
    },
  },
  items: { orderBy },
  payments: { orderBy },
} satisfies Prisma.PosSaleInclude;

export type TerminalRow = Prisma.PosTerminalGetPayload<{ include: typeof terminalInclude }>;
export type SessionRow = Prisma.PosSessionGetPayload<{ include: typeof sessionInclude }>;
export type SaleRow = Prisma.PosSaleGetPayload<{ include: typeof saleInclude }>;

const nullableDecimal = (value: Prisma.Decimal | null) => (value ? value.toFixed() : null);

export function toTerminalDto(t: TerminalRow): PosTerminalDto {
  return {
    id: t.id,
    name: t.name,
    code: t.code,
    warehouseId: t.warehouseId,
    warehouseName: t.warehouse.name,
    branchId: t.warehouse.branchId,
    isActive: t.isActive,
    openSession: t.sessions[0] ?? null,
    createdAt: t.createdAt.toISOString(),
  };
}

export function toSessionDto(s: SessionRow): PosSessionDto {
  return {
    id: s.id,
    number: s.number,
    terminalId: s.terminalId,
    terminalName: s.terminal.name,
    terminalCode: s.terminal.code,
    warehouseId: s.warehouseId,
    warehouseName: s.warehouse.name,
    cashierId: s.cashierId,
    cashierName: s.cashierName,
    status: s.status,
    currency: s.currency,
    openingCash: decimalToString(s.openingCash),
    expectedCash: nullableDecimal(s.expectedCash),
    countedCash: nullableDecimal(s.countedCash),
    cashDifference: nullableDecimal(s.cashDifference),
    closingNote: s.closingNote,
    closedById: s.closedById,
    openedAt: s.openedAt.toISOString(),
    closedAt: iso(s.closedAt),
  };
}

export function toSaleDto(s: SaleRow): PosSaleDto {
  return {
    id: s.id,
    number: s.number,
    sessionId: s.sessionId,
    sessionNumber: s.session.number,
    terminalId: s.session.terminalId,
    terminalName: s.session.terminal.name,
    warehouseId: s.warehouseId,
    cashierId: s.session.cashierId,
    cashierName: s.session.cashierName,
    currency: s.currency,
    subtotal: decimalToString(s.subtotal),
    discountTotal: decimalToString(s.discountTotal),
    taxTotal: decimalToString(s.taxTotal),
    total: decimalToString(s.total),
    changeDue: decimalToString(s.changeDue),
    note: s.note,
    createdAt: s.createdAt.toISOString(),
    // unitCost is left out: cashiers and receipts must not show it.
    items: s.items.map((i) => ({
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
    payments: s.payments.map((p) => ({
      method: p.method,
      amount: decimalToString(p.amount),
      tendered: decimalToString(p.tendered),
      reference: p.reference,
    })),
  };
}

/** Prisma aggregate selection matching `toSalesTotals`. */
export const salesTotalsArgs = {
  _count: { _all: true },
  _sum: { subtotal: true, discountTotal: true, taxTotal: true, total: true },
} as const;

export function toSalesTotals(row: {
  _count: { _all: number };
  _sum: Record<'subtotal' | 'discountTotal' | 'taxTotal' | 'total', Prisma.Decimal | null>;
}): PosSalesTotalsDto {
  return {
    saleCount: row._count._all,
    subtotal: decimalToString(row._sum.subtotal),
    discountTotal: decimalToString(row._sum.discountTotal),
    taxTotal: decimalToString(row._sum.taxTotal),
    total: decimalToString(row._sum.total),
  };
}

export function toPaymentTotal(row: {
  method: PosPaymentMethod;
  _count: { _all: number };
  _sum: { amount: Prisma.Decimal | null };
}): PosPaymentTotalDto {
  return {
    method: row.method,
    count: row._count._all,
    amount: decimalToString(row._sum.amount),
  };
}
