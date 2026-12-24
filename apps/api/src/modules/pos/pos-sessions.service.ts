import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PERMISSIONS, type PosSessionDto, type PosSessionSummaryDto } from '@zylvexa/contracts';
import { compareDecimal } from '@zylvexa/shared-utils';
import { hasPermission, type TenantContext } from '../../common/context/tenant-context';
import { AppException } from '../../common/errors/app.exception';
import { Paginated } from '../../common/http/paginated';
import { nextDocumentNumber } from '../../common/utils/document-number';
import { assertMoney } from '../../common/utils/money';
import { PrismaService, type Tx } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { InventoryAccessService } from '../inventory/inventory-access.service';
import {
  type CashMovementDto,
  type CloseSessionDto,
  type ListSessionsDto,
  type OpenSessionDto,
} from './dto/pos.dto';
import { PosTerminalsService } from './pos-terminals.service';
import {
  returnTotalsArgs,
  salesTotalsArgs,
  sessionInclude,
  type SessionRow,
  toPaymentTotal,
  toReturnTotals,
  toSalesTotals,
  toSessionDto,
} from './pos.mapper';

const ZERO = new Prisma.Decimal(0);

/**
 * Cashier sessions and the cash drawer. Sales, returns, cash movements and closing all lock the session
 * row first, so the expected cash calculated on closing can never miss one.
 */
@Injectable()
export class PosSessionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly terminals: PosTerminalsService,
    private readonly access: InventoryAccessService,
    private readonly audit: AuditService,
  ) {}

  async open(ctx: TenantContext, dto: OpenSessionDto): Promise<PosSessionDto> {
    return this.prisma.transaction(async (tx) => {
      const terminal = await this.terminals.lock(tx, ctx, dto.terminalId);
      if (!terminal.isActive) throw AppException.badRequest('POS terminal is inactive');
      const warehouse = await this.access.warehouse(ctx, terminal.warehouseId, tx);
      if (!warehouse.isActive) throw AppException.badRequest('Warehouse is inactive');
      if (terminal.sessions.length > 0) {
        throw AppException.conflict('This terminal already has an open session', [
          { cashierName: terminal.sessions[0].cashierName },
        ]);
      }
      // A concurrent request that slips past this check is stopped by a partial unique index.
      const own = await tx.posSession.findFirst({
        where: { tenantId: ctx.tenantId, cashierId: ctx.userId, status: 'OPEN' },
        select: { id: true, number: true },
      });
      if (own) throw AppException.conflict('You already have an open session', [own]);

      const [{ currency }, { name: cashierName }] = [
        await tx.tenant.findUniqueOrThrow({ where: { id: ctx.tenantId } }),
        await tx.user.findUniqueOrThrow({ where: { id: ctx.userId } }),
      ];
      const number = await nextDocumentNumber(tx, ctx.tenantId, 'pos_session', 'POS');
      const session = await tx.posSession.create({
        data: {
          tenantId: ctx.tenantId,
          number,
          terminalId: terminal.id,
          warehouseId: terminal.warehouseId,
          cashierId: ctx.userId,
          cashierName,
          currency,
          openingCash: assertMoney(dto.openingCash, currency),
        },
        include: sessionInclude,
      });
      await this.record(tx, 'opened', session.id, {
        number,
        terminalId: terminal.id,
        openingCash: dto.openingCash,
      });
      return toSessionDto(session);
    });
  }

  async addCashMovement(
    ctx: TenantContext,
    id: string,
    dto: CashMovementDto,
  ): Promise<PosSessionSummaryDto> {
    return this.prisma.transaction(async (tx) => {
      const session = await this.lockOpen(tx, ctx, id);
      const amount = assertMoney(dto.amount, session.currency);
      if (compareDecimal(amount, '0') === 0) {
        throw AppException.badRequest('Amount must be greater than zero');
      }
      if (dto.type === 'CASH_OUT') await this.requireCash(tx, session, amount);
      await tx.posCashMovement.create({
        data: {
          tenantId: ctx.tenantId,
          sessionId: id,
          type: dto.type,
          amount,
          reason: dto.reason,
          createdById: ctx.userId,
        },
      });
      await this.record(tx, 'cash_moved', id, { type: dto.type, amount, reason: dto.reason });
      return this.buildSummary(tx, session);
    });
  }

  /** Closes the register and stores the difference between counted and expected cash. */
  async close(ctx: TenantContext, id: string, dto: CloseSessionDto): Promise<PosSessionSummaryDto> {
    return this.prisma.transaction(async (tx) => {
      const session = await this.lockOpen(tx, ctx, id);
      const countedCash = new Prisma.Decimal(assertMoney(dto.countedCash, session.currency));
      const { expected } = await this.drawer(tx, session);
      const cashDifference = countedCash.minus(expected);
      const closed = await tx.posSession.update({
        where: { id },
        data: {
          status: 'CLOSED',
          expectedCash: expected,
          countedCash,
          cashDifference,
          closingNote: dto.note,
          closedById: ctx.userId,
          closedAt: new Date(),
        },
        include: sessionInclude,
      });
      await this.record(tx, 'closed', id, {
        number: session.number,
        expectedCash: expected.toFixed(),
        countedCash: countedCash.toFixed(),
        cashDifference: cashDifference.toFixed(),
      });
      return this.buildSummary(tx, closed);
    });
  }

  /** The caller's own open session, or null. Lets the till resume after a reload. */
  async current(ctx: TenantContext): Promise<PosSessionDto | null> {
    const session = await this.prisma.posSession.findFirst({
      where: { tenantId: ctx.tenantId, cashierId: ctx.userId, status: 'OPEN' },
      include: sessionInclude,
    });
    return session && toSessionDto(session);
  }

  async summary(ctx: TenantContext, id: string): Promise<PosSessionSummaryDto> {
    const session = await this.prisma.posSession.findFirst({
      where: { id, tenantId: ctx.tenantId, ...this.visible(ctx) },
      include: sessionInclude,
    });
    if (!session) throw AppException.notFound('POS session');
    await this.access.warehouse(ctx, session.warehouseId);
    return this.buildSummary(this.prisma, session);
  }

  async list(ctx: TenantContext, q: ListSessionsDto): Promise<Paginated<PosSessionDto>> {
    const { page, pageSize, skip, take } = q.pagination;
    const sort = q.sortOrder ?? 'desc';
    const where: Prisma.PosSessionWhereInput = {
      tenantId: ctx.tenantId,
      status: q.status,
      terminalId: q.terminalId,
      warehouseId: await this.access.warehouseFilter(ctx, q.warehouseId),
      AND: [{ cashierId: q.cashierId }, this.visible(ctx)],
      ...(q.search ? { number: { contains: q.search, mode: 'insensitive' } } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.posSession.findMany({
        where,
        include: sessionInclude,
        orderBy: [{ openedAt: sort }, { id: sort }],
        skip,
        take,
      }),
      this.prisma.posSession.count({ where }),
    ]);
    return new Paginated(rows.map(toSessionDto), page, pageSize, total);
  }

  /** Cashiers see their own sessions; `pos.manage` shows everyone's. */
  visible(ctx: TenantContext): { cashierId?: string } {
    return hasPermission(ctx, PERMISSIONS.POS_MANAGE) ? {} : { cashierId: ctx.userId };
  }

  /** Row-locks an open session the caller may operate, and checks branch access. */
  async lockOpen(tx: Tx, ctx: TenantContext, id: string): Promise<SessionRow> {
    await tx.$queryRaw`
      SELECT id FROM pos_sessions WHERE id = ${id}::uuid AND tenant_id = ${ctx.tenantId}::uuid FOR UPDATE`;
    const session = await tx.posSession.findFirst({
      where: { id, tenantId: ctx.tenantId, ...this.visible(ctx) },
      include: sessionInclude,
    });
    if (!session) throw AppException.notFound('POS session');
    await this.access.warehouse(ctx, session.warehouseId, tx);
    if (session.status !== 'OPEN') throw AppException.conflict('This POS session is closed');
    return session;
  }

  /** Refuses to pay out more than the drawer holds. The caller has locked the session. */
  async requireCash(tx: Tx, session: SessionRow, amount: string): Promise<void> {
    const { expected } = await this.drawer(tx, session);
    if (expected.lessThan(amount)) {
      throw AppException.conflict('There is not enough cash in the drawer', [
        { available: expected.toFixed() },
      ]);
    }
  }

  /** Cash the drawer should hold, calculated from its opening float and recorded movements. */
  private async drawer(client: Tx | PrismaService, session: SessionRow) {
    const { tenantId, id: sessionId } = session;
    const [paid, refunded, moved] = [
      await client.posPayment.aggregate({
        where: { tenantId, method: 'CASH', sale: { sessionId } },
        _sum: { amount: true },
      }),
      await client.posReturn.aggregate({
        where: { tenantId, sessionId, refundMethod: 'CASH' },
        _sum: { total: true },
      }),
      await client.posCashMovement.groupBy({
        by: ['type'],
        where: { tenantId, sessionId },
        _sum: { amount: true },
      }),
    ];
    const movedTotal = (type: string) => moved.find((m) => m.type === type)?._sum.amount ?? ZERO;
    const sales = paid._sum.amount ?? ZERO;
    const refunds = refunded._sum.total ?? ZERO;
    const cashIn = movedTotal('CASH_IN');
    const cashOut = movedTotal('CASH_OUT');
    const expected = session.openingCash.plus(sales).minus(refunds).plus(cashIn).minus(cashOut);
    return { sales, refunds, cashIn, cashOut, expected };
  }

  private async buildSummary(
    client: Tx | PrismaService,
    session: SessionRow,
  ): Promise<PosSessionSummaryDto> {
    const { tenantId, id: sessionId } = session;
    const sales = await client.posSale.aggregate({
      where: { tenantId, sessionId },
      ...salesTotalsArgs,
    });
    const payments = await client.posPayment.groupBy({
      by: ['method'],
      where: { tenantId, sale: { sessionId } },
      _count: { _all: true },
      _sum: { amount: true },
      orderBy: { method: 'asc' },
    });
    const returns = await client.posReturn.groupBy({
      by: ['refundMethod'],
      where: { tenantId, sessionId },
      ...returnTotalsArgs,
      orderBy: { refundMethod: 'asc' },
    });
    const movements = await client.posCashMovement.findMany({
      where: { tenantId, sessionId },
      orderBy: { id: 'asc' },
    });
    const drawer = await this.drawer(client, session);
    return {
      session: toSessionDto(session),
      sales: toSalesTotals(sales),
      payments: payments.map(toPaymentTotal),
      returns: toReturnTotals(returns),
      cash: {
        opening: session.openingCash.toFixed(),
        sales: drawer.sales.toFixed(),
        refunds: drawer.refunds.toFixed(),
        cashIn: drawer.cashIn.toFixed(),
        cashOut: drawer.cashOut.toFixed(),
        expected: drawer.expected.toFixed(),
      },
      cashMovements: movements.map((m) => ({
        id: m.id,
        type: m.type,
        amount: m.amount.toFixed(),
        reason: m.reason,
        createdById: m.createdById,
        createdAt: m.createdAt.toISOString(),
      })),
    };
  }

  private record(tx: Tx, event: string, id: string, metadata: Record<string, unknown>) {
    return this.audit.record(
      { action: `pos_session.${event}`, entityType: 'pos_session', entityId: id, metadata },
      tx,
    );
  }
}
