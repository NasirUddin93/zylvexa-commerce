import { Injectable } from '@nestjs/common';
import { type PosSalesReportDto } from '@zylvexa/contracts';
import { type TenantContext } from '../../common/context/tenant-context';
import { AppException } from '../../common/errors/app.exception';
import { decimalToString } from '../../common/utils/serialize';
import { PrismaService } from '../../database/prisma.service';
import { InventoryAccessService } from '../inventory/inventory-access.service';
import { type PosReportDto } from './dto/pos.dto';
import { salesTotalsArgs, toPaymentTotal, toSalesTotals } from './pos.mapper';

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
    const [sales, closures] = await Promise.all([
      this.prisma.posSale.groupBy({
        by: ['currency'],
        where: { ...scope, createdAt: period },
        ...salesTotalsArgs,
        orderBy: { currency: 'asc' },
      }),
      this.prisma.posSession.groupBy({
        by: ['currency'],
        where: { ...scope, closedAt: period },
        _count: { _all: true },
        _sum: { cashDifference: true },
        orderBy: { currency: 'asc' },
      }),
    ]);
    const totals = await Promise.all(
      sales.map(async (row) => {
        const payments = await this.prisma.posPayment.groupBy({
          by: ['method'],
          where: {
            tenantId: ctx.tenantId,
            sale: { ...scope, currency: row.currency, createdAt: period },
          },
          _count: { _all: true },
          _sum: { amount: true },
          orderBy: { method: 'asc' },
        });
        return {
          currency: row.currency,
          ...toSalesTotals(row),
          payments: payments.map(toPaymentTotal),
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
