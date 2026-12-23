import { Injectable } from '@nestjs/common';
import { type Prisma, type Supplier } from '@prisma/client';
import { type SupplierDto } from '@zylvexa/contracts';
import { type TenantContext } from '../../common/context/tenant-context';
import { AppException } from '../../common/errors/app.exception';
import { Paginated } from '../../common/http/paginated';
import { PrismaService, type Tx } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import {
  type CreateSupplierDto,
  type ListSuppliersDto,
  type UpdateSupplierDto,
} from './dto/supplier.dto';

function toDto(s: Supplier): SupplierDto {
  return {
    id: s.id,
    name: s.name,
    contactName: s.contactName,
    email: s.email,
    phone: s.phone,
    address: s.address,
    taxNumber: s.taxNumber,
    note: s.note,
    isActive: s.isActive,
    createdAt: s.createdAt.toISOString(),
  };
}

/** Suppliers belong to the whole tenant; they are deactivated, never deleted. */
@Injectable()
export class SuppliersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(ctx: TenantContext, q: ListSuppliersDto): Promise<Paginated<SupplierDto>> {
    const { page, pageSize, skip, take } = q.pagination;
    const contains = q.search ? { contains: q.search, mode: 'insensitive' as const } : undefined;
    const where: Prisma.SupplierWhereInput = {
      tenantId: ctx.tenantId,
      isActive: q.isActive,
      ...(contains
        ? { OR: [{ name: contains }, { contactName: contains }, { phone: contains }] }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.supplier.findMany({
        where,
        orderBy: [{ name: q.sortOrder ?? 'asc' }, { id: 'asc' }],
        skip,
        take,
      }),
      this.prisma.supplier.count({ where }),
    ]);
    return new Paginated(rows.map(toDto), page, pageSize, total);
  }

  async get(ctx: TenantContext, id: string): Promise<SupplierDto> {
    return toDto(await this.find(ctx, id));
  }

  /** A supplier that may be used on a new or edited purchase order. */
  async assertOrderable(ctx: TenantContext, id: string, client?: Tx): Promise<void> {
    const supplier = await this.find(ctx, id, client);
    if (!supplier.isActive) throw AppException.badRequest('Supplier is inactive');
  }

  async create(ctx: TenantContext, dto: CreateSupplierDto): Promise<SupplierDto> {
    return this.prisma.transaction(async (tx) => {
      const supplier = await tx.supplier.create({ data: { ...dto, tenantId: ctx.tenantId } });
      await this.audit.record(
        {
          action: 'supplier.created',
          entityType: 'supplier',
          entityId: supplier.id,
          metadata: { name: supplier.name },
        },
        tx,
      );
      return toDto(supplier);
    });
  }

  async update(ctx: TenantContext, id: string, dto: UpdateSupplierDto): Promise<SupplierDto> {
    return this.prisma.transaction(async (tx) => {
      await this.find(ctx, id, tx);
      const supplier = await tx.supplier.update({ where: { id }, data: dto });
      await this.audit.record(
        {
          action: 'supplier.updated',
          entityType: 'supplier',
          entityId: id,
          metadata: { fields: Object.keys(dto), isActive: supplier.isActive },
        },
        tx,
      );
      return toDto(supplier);
    });
  }

  private async find(
    ctx: TenantContext,
    id: string,
    client: Tx | PrismaService = this.prisma,
  ): Promise<Supplier> {
    const supplier = await client.supplier.findFirst({ where: { id, tenantId: ctx.tenantId } });
    if (!supplier) throw AppException.notFound('Supplier');
    return supplier;
  }
}
