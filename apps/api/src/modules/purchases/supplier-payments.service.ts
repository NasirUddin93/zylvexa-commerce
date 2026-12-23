import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { type SupplierBalanceDto, type SupplierPaymentDto } from '@zylvexa/contracts';
import { compareDecimal, currencyScale, roundMoney } from '@zylvexa/shared-utils';
import { type TenantContext } from '../../common/context/tenant-context';
import { AppException } from '../../common/errors/app.exception';
import { Paginated } from '../../common/http/paginated';
import { nextDocumentNumber } from '../../common/utils/document-number';
import { decimalToString, iso } from '../../common/utils/serialize';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { SuppliersService } from '../suppliers/suppliers.service';
import {
  type CreateSupplierPaymentDto,
  type ListSupplierPaymentsDto,
} from './dto/supplier-payment.dto';

const include = {
  supplier: { select: { name: true } },
} satisfies Prisma.SupplierPaymentInclude;
type PaymentRow = Prisma.SupplierPaymentGetPayload<{ include: typeof include }>;

function toDto(p: PaymentRow): SupplierPaymentDto {
  return {
    id: p.id,
    number: p.number,
    supplierId: p.supplierId,
    supplierName: p.supplier.name,
    amount: decimalToString(p.amount),
    currency: p.currency,
    method: p.method,
    reference: p.reference,
    paidOn: p.paidOn.toISOString().slice(0, 10),
    note: p.note,
    createdById: p.createdById,
    createdAt: p.createdAt.toISOString(),
    voidedAt: iso(p.voidedAt),
    voidReason: p.voidReason,
  };
}

/** Today's calendar date (YYYY-MM-DD) in a time zone; the en-CA locale uses this format. */
const todayIn = (timeZone: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone, dateStyle: 'short' }).format(new Date());

/**
 * Payments are made on account: they lower what is owed to the supplier as a whole. Paying more
 * than is owed is allowed, because suppliers are often paid in advance. Balances cover every
 * branch, so all of this needs `purchases.pay`, not just `purchases.read`.
 */
@Injectable()
export class SupplierPaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly suppliers: SuppliersService,
    private readonly audit: AuditService,
  ) {}

  async create(ctx: TenantContext, dto: CreateSupplierPaymentDto): Promise<SupplierPaymentDto> {
    return this.prisma.transaction(async (tx) => {
      // Inactive suppliers can still be paid what they are owed.
      await this.suppliers.find(ctx, dto.supplierId, tx);
      const { currency, timezone } = await tx.tenant.findUniqueOrThrow({
        where: { id: ctx.tenantId },
        select: { currency: true, timezone: true },
      });
      if (compareDecimal(roundMoney(dto.amount, currency), dto.amount) !== 0) {
        throw AppException.badRequest(
          `amount can have at most ${currencyScale(currency)} decimals in ${currency}`,
        );
      }
      if (dto.paidOn > todayIn(timezone)) {
        throw AppException.badRequest('paidOn cannot be in the future');
      }

      const payment = await tx.supplierPayment.create({
        data: {
          tenantId: ctx.tenantId,
          number: await nextDocumentNumber(tx, ctx.tenantId, 'supplier_payment', 'SPY'),
          supplierId: dto.supplierId,
          amount: dto.amount,
          currency,
          method: dto.method,
          reference: dto.reference || null,
          paidOn: new Date(dto.paidOn),
          note: dto.note || null,
          createdById: ctx.userId,
        },
        include,
      });
      await this.audit.record(
        {
          action: 'supplier_payment.created',
          entityType: 'supplier_payment',
          entityId: payment.id,
          metadata: {
            number: payment.number,
            supplierId: dto.supplierId,
            amount: dto.amount,
            currency,
            method: dto.method,
            paidOn: dto.paidOn,
          },
        },
        tx,
      );
      return toDto(payment);
    });
  }

  async void(ctx: TenantContext, id: string, reason: string): Promise<SupplierPaymentDto> {
    return this.prisma.transaction(async (tx) => {
      // Conditional update: of several concurrent requests, only one can void the payment.
      const { count } = await tx.supplierPayment.updateMany({
        where: { id, tenantId: ctx.tenantId, voidedAt: null },
        data: { voidedAt: new Date(), voidedById: ctx.userId, voidReason: reason },
      });
      const payment = await tx.supplierPayment.findFirst({
        where: { id, tenantId: ctx.tenantId },
        include,
      });
      if (!payment) throw AppException.notFound('Supplier payment');
      if (count === 0) throw AppException.conflict('This payment is already voided');
      await this.audit.record(
        {
          action: 'supplier_payment.voided',
          entityType: 'supplier_payment',
          entityId: id,
          metadata: { number: payment.number, amount: payment.amount.toFixed(), reason },
        },
        tx,
      );
      return toDto(payment);
    });
  }

  async get(ctx: TenantContext, id: string): Promise<SupplierPaymentDto> {
    const payment = await this.prisma.supplierPayment.findFirst({
      where: { id, tenantId: ctx.tenantId },
      include,
    });
    if (!payment) throw AppException.notFound('Supplier payment');
    return toDto(payment);
  }

  async list(
    ctx: TenantContext,
    q: ListSupplierPaymentsDto,
  ): Promise<Paginated<SupplierPaymentDto>> {
    const { page, pageSize, skip, take } = q.pagination;
    const contains = q.search ? { contains: q.search, mode: 'insensitive' as const } : undefined;
    const where: Prisma.SupplierPaymentWhereInput = {
      tenantId: ctx.tenantId,
      supplierId: q.supplierId,
      ...(contains
        ? { OR: [{ number: contains }, { reference: contains }, { supplier: { name: contains } }] }
        : {}),
    };
    const sort = q.sortOrder ?? 'desc';
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.supplierPayment.findMany({
        where,
        include,
        orderBy: [{ paidOn: sort }, { id: sort }],
        skip,
        take,
      }),
      this.prisma.supplierPayment.count({ where }),
    ]);
    return new Paginated(rows.map(toDto), page, pageSize, total);
  }

  /** Every supplier with purchases or payments. One statement, so the figures always agree. */
  async balances(ctx: TenantContext, supplierId?: string): Promise<SupplierBalanceDto[]> {
    const mine = Prisma.sql`tenant_id = ${ctx.tenantId}::uuid ${
      supplierId ? Prisma.sql`AND supplier_id = ${supplierId}::uuid` : Prisma.empty
    }`;
    const rows = await this.prisma.$queryRaw<
      {
        supplierId: string;
        supplierName: string;
        currency: string;
        received: Prisma.Decimal;
        returned: Prisma.Decimal;
        paid: Prisma.Decimal;
      }[]
    >`
      SELECT s.id AS "supplierId", s.name AS "supplierName", x.currency,
             SUM(x.received) AS received, SUM(x.returned) AS returned, SUM(x.paid) AS paid
      FROM (
        SELECT supplier_id, currency, total AS received, 0::numeric AS returned, 0::numeric AS paid
        FROM goods_receipts WHERE ${mine}
        UNION ALL
        SELECT supplier_id, currency, 0, total, 0 FROM supplier_returns WHERE ${mine}
        UNION ALL
        SELECT supplier_id, currency, 0, 0, amount FROM supplier_payments
        WHERE ${mine} AND voided_at IS NULL
      ) x
      JOIN suppliers s ON s.id = x.supplier_id
      GROUP BY s.id, s.name, x.currency
      ORDER BY s.name, x.currency`;
    return rows.map((r) => ({
      ...r,
      received: decimalToString(r.received),
      returned: decimalToString(r.returned),
      paid: decimalToString(r.paid),
      balance: decimalToString(r.received.minus(r.returned).minus(r.paid)),
    }));
  }
}
