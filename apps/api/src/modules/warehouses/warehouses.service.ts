import { Injectable } from '@nestjs/common';
import { type Warehouse } from '@prisma/client';
import { type WarehouseDto } from '@zylvexa/contracts';
import {
  assertBranchAccess,
  branchScope,
  type TenantContext,
} from '../../common/context/tenant-context';
import { AppException } from '../../common/errors/app.exception';
import { PrismaService, type Tx } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import {
  type CreateLocationDto,
  type CreateWarehouseDto,
  type UpdateWarehouseDto,
} from './dto/warehouse.dto';

export function toWarehouseDto(w: Warehouse): WarehouseDto {
  return {
    id: w.id,
    branchId: w.branchId,
    name: w.name,
    code: w.code,
    isActive: w.isActive,
    createdAt: w.createdAt.toISOString(),
  };
}

@Injectable()
export class WarehousesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(ctx: TenantContext, branchId?: string): Promise<WarehouseDto[]> {
    if (branchId) assertBranchAccess(ctx, branchId);
    const rows = await this.prisma.warehouse.findMany({
      where: { tenantId: ctx.tenantId, branchId: branchId ?? branchScope(ctx) },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map(toWarehouseDto);
  }

  /**
   * Loads a warehouse of the current tenant and enforces branch access.
   * Every inventory operation goes through this check.
   */
  async getAccessible(
    ctx: TenantContext,
    id: string,
    client: Tx | PrismaService = this.prisma,
  ): Promise<Warehouse> {
    const warehouse = await client.warehouse.findFirst({ where: { id, tenantId: ctx.tenantId } });
    if (!warehouse) throw AppException.notFound('Warehouse');
    assertBranchAccess(ctx, warehouse.branchId);
    return warehouse;
  }

  async get(ctx: TenantContext, id: string): Promise<WarehouseDto> {
    return toWarehouseDto(await this.getAccessible(ctx, id));
  }

  async create(ctx: TenantContext, dto: CreateWarehouseDto): Promise<WarehouseDto> {
    const branch = await this.prisma.branch.findFirst({
      where: { id: dto.branchId, tenantId: ctx.tenantId },
    });
    if (!branch) throw AppException.notFound('Branch');
    assertBranchAccess(ctx, branch.id);
    return this.prisma.transaction(async (tx) => {
      const warehouse = await tx.warehouse.create({ data: { ...dto, tenantId: ctx.tenantId } });
      await this.audit.record(
        {
          action: 'warehouse.created',
          entityType: 'warehouse',
          entityId: warehouse.id,
          metadata: { ...dto },
        },
        tx,
      );
      return toWarehouseDto(warehouse);
    });
  }

  async update(ctx: TenantContext, id: string, dto: UpdateWarehouseDto): Promise<WarehouseDto> {
    await this.getAccessible(ctx, id);
    return this.prisma.transaction(async (tx) => {
      const warehouse = await tx.warehouse.update({ where: { id }, data: dto });
      await this.audit.record(
        {
          action: 'warehouse.updated',
          entityType: 'warehouse',
          entityId: id,
          metadata: { ...dto },
        },
        tx,
      );
      return toWarehouseDto(warehouse);
    });
  }

  async listLocations(ctx: TenantContext, warehouseId: string) {
    await this.getAccessible(ctx, warehouseId);
    return this.prisma.warehouseLocation.findMany({
      where: { tenantId: ctx.tenantId, warehouseId },
      orderBy: { code: 'asc' },
    });
  }

  async createLocation(ctx: TenantContext, warehouseId: string, dto: CreateLocationDto) {
    await this.getAccessible(ctx, warehouseId);
    const location = await this.prisma.warehouseLocation.create({
      data: { ...dto, tenantId: ctx.tenantId, warehouseId },
    });
    await this.audit.record({
      action: 'warehouse.location_created',
      entityType: 'warehouse_location',
      entityId: location.id,
    });
    return location;
  }
}
