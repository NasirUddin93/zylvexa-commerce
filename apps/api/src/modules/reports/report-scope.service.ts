import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { type TenantContext } from '../../common/context/tenant-context';
import { AppException } from '../../common/errors/app.exception';
import { PrismaService } from '../../database/prisma.service';
import { InventoryAccessService } from '../inventory/inventory-access.service';
import { type PeriodReportDto } from './dto/report.dto';

const DAY_MS = 24 * 60 * 60_000;
/** Five years and a leap day. */
const MAX_DAYS = 5 * 365 + 1;

export interface WarehouseScope {
  tenantId: string;
  /** Undefined means every warehouse of the business. */
  warehouseIds?: string[];
}

export interface PeriodScope extends WarehouseScope {
  timezone: string;
  /** Number of days in the period. */
  days: number;
  start: Prisma.Sql;
  /** Exclusive. */
  end: Prisma.Sql;
}

/** SQL condition that a time lies in the period. */
export const during = (at: Prisma.Sql, p: PeriodScope) =>
  Prisma.sql`${at} >= ${p.start} AND ${at} < ${p.end}`;

/** SQL condition that a warehouse is one the report may show. */
export const inWarehouses = (id: Prisma.Sql, { warehouseIds }: WarehouseScope) =>
  warehouseIds ? Prisma.sql`${id} = ANY(${warehouseIds}::uuid[])` : Prisma.sql`TRUE`;

/** What a member may see, and where the days of their business begin and end. */
@Injectable()
export class ReportScopeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: InventoryAccessService,
  ) {}

  async warehouses(ctx: TenantContext, warehouseId?: string): Promise<WarehouseScope> {
    const warehouseIds = warehouseId
      ? [(await this.access.warehouse(ctx, warehouseId)).id]
      : await this.access.accessibleWarehouseIds(ctx);
    return { tenantId: ctx.tenantId, warehouseIds };
  }

  async period(ctx: TenantContext, q: PeriodReportDto): Promise<PeriodScope> {
    const days = (Date.parse(q.to) - Date.parse(q.from)) / DAY_MS + 1;
    if (days < 1) throw AppException.badRequest('"from" must not be after "to"');
    if (days > MAX_DAYS) throw AppException.badRequest('A report covers five years at most');
    const { timezone } = await this.prisma.tenant.findUniqueOrThrow({
      where: { id: ctx.tenantId },
      select: { timezone: true },
    });
    assertTimezone(timezone);
    return {
      ...(await this.warehouses(ctx, q.warehouseId)),
      timezone,
      days,
      start: Prisma.sql`(${q.from}::date::timestamp AT TIME ZONE ${timezone})`,
      end: Prisma.sql`((${q.to}::date + 1)::timestamp AT TIME ZONE ${timezone})`,
    };
  }
}

/** Older businesses may have saved anything. */
function assertTimezone(timeZone: string): void {
  try {
    new Intl.DateTimeFormat('en', { timeZone });
  } catch {
    throw AppException.conflict('Enter a valid time zone, such as Asia/Dhaka, in the settings');
  }
}
