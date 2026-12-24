import { Injectable } from '@nestjs/common';
import { type PosSalesReportDto } from '@zylvexa/contracts';
import { type TenantContext } from '../../common/context/tenant-context';
import { AppException } from '../../common/errors/app.exception';
import { decimalToString } from '../../common/utils/serialize';
import { PrismaService } from '../../database/prisma.service';
import { InventoryAccessService } from '../inventory/inventory-access.service';
import { type PosReportDto } from './dto/pos.dto';
import {
  returnTotalsArgs,
  salesTotalsArgs,
  toPaymentTotal,
  toReturnTotals,
  toSalesTotals,
} from './pos.mapper';

/** Sales summary for a period (e.g. one day) across terminals. */
@Injectable()
export class PosReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: InventoryAccessService,
  ) {}

  async summary(ctx: TenantContext, q: PosReportDto): Promise<PosSalesReportDto> {
    const period = { gte: new Date(q.from), lt: new Date(q.to) };
    if (period.gte >= period.lt) throw AppException.badRequest('"from" must be before "to"');
    const scope = {
      tenantId: ctx.tenantId,
      warehouseId: await this.access.warehouseFilter(ctx, q.warehouseId),
    };
    const [sales, returns, closures] = await Promise.all([
      this.prisma.posSale.groupBy({
        by: ['currency'],
        where: { ...scope, createdAt: period },
        ...salesTotalsArgs,
        orderBy: { currency: 'asc' },
      }),
      this.prisma.posReturn.groupBy({
        by: ['currency', 'refundMethod'],
        where: { ...scope, createdAt: period },
        ...returnTotalsArgs,
        orderBy: [{ currency: 'asc' }, { refundMethod: 'asc' }],
      }),
      this.prisma.posSession.groupBy({
        by: ['currency'],
        where: { ...scope, closedAt: period },
        _count: { _all: true },
        _sum: { cashDifference: true },
        orderBy: { currency: 'asc' },
      }),
    ]);
    // A period can have returns without any sale.
    const currencies = [...new Set([...sales, ...returns].map((r) => r.currency))].sort();
    const totals = await Promise.all(
      currencies.map(async (currency) => {
        const payments = await this.prisma.posPayment.groupBy({
          by: ['method'],
          where: {
            tenantId: ctx.tenantId,
            sale: { ...scope, currency, createdAt: period },
          },
          _count: { _all: true },
          _sum: { amount: true },
          orderBy: { method: 'asc' },
        });
        return {
          currency,
          ...toSalesTotals(sales.find((s) => s.currency === currency)),
          payments: payments.map(toPaymentTotal),
          returns: toReturnTotals(returns.filter((r) => r.currency === currency)),
        };
      }),
    );
    return {
      totals,
      closures: closures.map((c) => ({
        currency: c.currency,
        sessionCount: c._count._all,
        cashDifference: decimalToString(c._sum.cashDifference),
      })),
    };
  }
}
