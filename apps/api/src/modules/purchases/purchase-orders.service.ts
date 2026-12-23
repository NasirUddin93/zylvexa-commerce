import { Injectable } from '@nestjs/common';
import { type Prisma } from '@prisma/client';
import { type PurchaseOrderDto, type PurchaseOrderStatus } from '@zylvexa/contracts';
import { type TenantContext } from '../../common/context/tenant-context';
import { AppException } from '../../common/errors/app.exception';
import { Paginated } from '../../common/http/paginated';
import { nextDocumentNumber } from '../../common/utils/document-number';
import { PrismaService, type Tx } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { InventoryAccessService } from '../inventory/inventory-access.service';
import { SuppliersService } from '../suppliers/suppliers.service';
import {
  type CreatePurchaseOrderDto,
  type ListPurchaseOrdersDto,
  type PurchaseOrderItemDto,
  type UpdatePurchaseOrderDto,
} from './dto/purchase.dto';
import { priceLines } from './purchase-amounts';
import { assertOrderTransition } from './purchase-order-state';
import { type OrderRow, toOrderDto, orderInclude } from './purchase.mapper';

const toDate = (value: string | null | undefined) => (value ? new Date(value) : value);

/**
 * Purchase orders: DRAFT → PENDING_APPROVAL → APPROVED → PARTIALLY_RECEIVED / RECEIVED.
 * Orders never change stock themselves; only goods receipts do.
 */
@Injectable()
export class PurchaseOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: InventoryAccessService,
    private readonly suppliers: SuppliersService,
    private readonly audit: AuditService,
  ) {}

  async create(ctx: TenantContext, dto: CreatePurchaseOrderDto): Promise<PurchaseOrderDto> {
    return this.prisma.transaction(async (tx) => {
      await this.access.warehouse(ctx, dto.warehouseId, tx);
      await this.suppliers.assertOrderable(ctx, dto.supplierId, tx);
      const { currency } = await tx.tenant.findUniqueOrThrow({ where: { id: ctx.tenantId } });
      const { lines, totals } = await this.price(tx, ctx, dto.items, currency);

      const number = await nextDocumentNumber(tx, ctx.tenantId, 'purchase_order', 'PO');
      const { id } = await tx.purchaseOrder.create({
        data: {
          tenantId: ctx.tenantId,
          number,
          supplierId: dto.supplierId,
          warehouseId: dto.warehouseId,
          currency,
          ...totals,
          expectedOn: toDate(dto.expectedOn),
          note: dto.note,
          createdById: ctx.userId,
        },
      });
      await this.insertLines(tx, ctx, id, lines);
      await this.record(tx, 'created', id, { number, total: totals.total, currency });
      return this.load(tx, id);
    });
  }

  async update(
    ctx: TenantContext,
    id: string,
    dto: UpdatePurchaseOrderDto,
  ): Promise<PurchaseOrderDto> {
    return this.prisma.transaction(async (tx) => {
      const order = await this.lock(tx, ctx, id);
      if (order.status !== 'DRAFT') {
        throw AppException.conflict('Only draft purchase orders can be edited');
      }
      if (dto.warehouseId) await this.access.warehouse(ctx, dto.warehouseId, tx);
      if (dto.supplierId) await this.suppliers.assertOrderable(ctx, dto.supplierId, tx);

      const priced = dto.items && (await this.price(tx, ctx, dto.items, order.currency));
      if (priced) {
        await tx.purchaseOrderItem.deleteMany({ where: { purchaseOrderId: id } });
        await this.insertLines(tx, ctx, id, priced.lines);
      }
      await tx.purchaseOrder.update({
        where: { id },
        data: {
          supplierId: dto.supplierId,
          warehouseId: dto.warehouseId,
          expectedOn: toDate(dto.expectedOn),
          note: dto.note,
          ...priced?.totals,
        },
      });
      await this.record(tx, 'updated', id, { fields: Object.keys(dto) });
      return this.load(tx, id);
    });
  }

  submit(ctx: TenantContext, id: string) {
    return this.transition(ctx, id, 'PENDING_APPROVAL', 'submitted', { submittedAt: new Date() });
  }

  approve(ctx: TenantContext, id: string) {
    return this.transition(ctx, id, 'APPROVED', 'approved', {
      approvedAt: new Date(),
      approvedById: ctx.userId,
    });
  }

  /** Sends a submitted order back to draft so it can be corrected. */
  reject(ctx: TenantContext, id: string, reason?: string) {
    return this.transition(ctx, id, 'DRAFT', 'rejected', { submittedAt: null }, reason);
  }

  cancel(ctx: TenantContext, id: string, reason?: string) {
    return this.transition(ctx, id, 'CANCELLED', 'cancelled', { cancelledAt: new Date() }, reason);
  }

  /** Ends a partially received order whose remaining units will not be delivered. */
  close(ctx: TenantContext, id: string, reason?: string) {
    return this.transition(ctx, id, 'CLOSED', 'closed', { completedAt: new Date() }, reason);
  }

  async get(ctx: TenantContext, id: string): Promise<PurchaseOrderDto> {
    const order = await this.prisma.purchaseOrder.findFirst({
      where: { id, tenantId: ctx.tenantId },
      include: orderInclude,
    });
    if (!order) throw AppException.notFound('Purchase order');
    await this.access.warehouse(ctx, order.warehouseId);
    return toOrderDto(order);
  }

  async list(ctx: TenantContext, q: ListPurchaseOrdersDto): Promise<Paginated<PurchaseOrderDto>> {
    const { page, pageSize, skip, take } = q.pagination;
    const sort = q.sortOrder ?? 'desc';
    const where: Prisma.PurchaseOrderWhereInput = {
      tenantId: ctx.tenantId,
      status: q.status,
      supplierId: q.supplierId,
      warehouseId: await this.access.warehouseFilter(ctx, q.warehouseId),
      ...(q.search ? { number: { contains: q.search, mode: 'insensitive' } } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.purchaseOrder.findMany({
        where,
        include: orderInclude,
        orderBy: [{ createdAt: sort }, { id: sort }],
        skip,
        take,
      }),
      this.prisma.purchaseOrder.count({ where }),
    ]);
    return new Paginated(rows.map(toOrderDto), page, pageSize, total);
  }

  /** Row-locks the order (serializing receipts and state changes) and checks branch access. */
  async lock(tx: Tx, ctx: TenantContext, id: string): Promise<OrderRow> {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM purchase_orders WHERE id = ${id}::uuid AND tenant_id = ${ctx.tenantId}::uuid FOR UPDATE`;
    if (locked.length === 0) throw AppException.notFound('Purchase order');
    const order = await tx.purchaseOrder.findUniqueOrThrow({
      where: { id },
      include: orderInclude,
    });
    await this.access.warehouse(ctx, order.warehouseId, tx);
    return order;
  }

  private async transition(
    ctx: TenantContext,
    id: string,
    to: PurchaseOrderStatus,
    event: string,
    data: Prisma.PurchaseOrderUncheckedUpdateInput,
    reason?: string,
  ): Promise<PurchaseOrderDto> {
    return this.prisma.transaction(async (tx) => {
      const order = await this.lock(tx, ctx, id);
      assertOrderTransition(order.status, to);
      await tx.purchaseOrder.update({ where: { id }, data: { ...data, status: to } });
      await this.record(tx, event, id, { from: order.status, to, reason });
      return this.load(tx, id);
    });
  }

  private async price(tx: Tx, ctx: TenantContext, items: PurchaseOrderItemDto[], currency: string) {
    await this.access.stockVariants(
      ctx,
      items.map((i) => i.variantId),
      tx,
    );
    return priceLines(
      items.map((i) => ({
        variantId: i.variantId,
        quantity: i.quantity,
        unitCost: i.unitCost,
        taxRate: i.taxRate ?? '0',
      })),
      currency,
    );
  }

  private async insertLines(
    tx: Tx,
    ctx: TenantContext,
    purchaseOrderId: string,
    lines: Omit<Prisma.PurchaseOrderItemCreateManyInput, 'tenantId' | 'purchaseOrderId'>[],
  ) {
    await tx.purchaseOrderItem.createMany({
      data: lines.map((l) => ({ ...l, tenantId: ctx.tenantId, purchaseOrderId })),
    });
  }

  private async load(tx: Tx, id: string): Promise<PurchaseOrderDto> {
    return toOrderDto(
      await tx.purchaseOrder.findUniqueOrThrow({ where: { id }, include: orderInclude }),
    );
  }

  private record(tx: Tx, event: string, id: string, metadata: Record<string, unknown>) {
    return this.audit.record(
      { action: `purchase_order.${event}`, entityType: 'purchase_order', entityId: id, metadata },
      tx,
    );
  }
}
