import { Injectable } from '@nestjs/common';
import { type Prisma, type StockTransfer, type StockTransferItem } from '@prisma/client';
import { type StockTransferDto, type TransferDestinationDto } from '@zylvexa/contracts';
import { type TenantContext } from '../../common/context/tenant-context';
import { AppException } from '../../common/errors/app.exception';
import { Paginated } from '../../common/http/paginated';
import { nextDocumentNumber } from '../../common/utils/document-number';
import { PrismaService, type Tx } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import {
  type CreateTransferDto,
  type ListTransfersDto,
  type ReceiveTransferDto,
} from './dto/inventory.dto';
import { InventoryAccessService } from './inventory-access.service';
import { StockLedgerService } from './stock-ledger.service';
import { assertTransition, statusAfterReceipt } from './transfer-state';

type TransferWithItems = StockTransfer & { items: StockTransferItem[] };

/**
 * Warehouse-to-warehouse transfers: DRAFT → IN_TRANSIT (source deducted) →
 * PARTIALLY_RECEIVED / COMPLETED (destination credited). Cancelling an in-transit transfer
 * returns the unreceived remainder to the source with compensating movements.
 */
@Injectable()
export class TransfersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: StockLedgerService,
    private readonly access: InventoryAccessService,
    private readonly audit: AuditService,
  ) {}

  async create(ctx: TenantContext, dto: CreateTransferDto): Promise<StockTransferDto> {
    if (dto.sourceWarehouseId === dto.destinationWarehouseId) {
      throw AppException.badRequest('Source and destination warehouses must differ');
    }
    await this.access.warehouse(ctx, dto.sourceWarehouseId);
    const destination = await this.prisma.warehouse.findFirst({
      where: { id: dto.destinationWarehouseId, tenantId: ctx.tenantId },
    });
    if (!destination) throw AppException.notFound('Destination warehouse');
    await this.access.stockVariants(
      ctx,
      dto.items.map((i) => i.variantId),
    );

    return this.prisma.transaction(async (tx) => {
      const number = await nextDocumentNumber(tx, ctx.tenantId, 'stock_transfer', 'TRF');
      const transfer = await tx.stockTransfer.create({
        data: {
          tenantId: ctx.tenantId,
          number,
          sourceWarehouseId: dto.sourceWarehouseId,
          destinationWarehouseId: dto.destinationWarehouseId,
          note: dto.note,
          createdById: ctx.userId,
          items: {
            create: dto.items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
          },
        },
        include: { items: true },
      });
      await this.audit.record(
        {
          action: 'inventory.transfer_created',
          entityType: 'stock_transfer',
          entityId: transfer.id,
          metadata: { number },
        },
        tx,
      );
      return this.toDto(tx, dto.dispatch ? await this.doDispatch(tx, ctx, transfer) : transfer);
    });
  }

  async dispatch(ctx: TenantContext, id: string): Promise<StockTransferDto> {
    return this.prisma.transaction(async (tx) => {
      const transfer = await this.lockTransfer(tx, ctx, id);
      await this.access.warehouse(ctx, transfer.sourceWarehouseId, tx);
      return this.toDto(tx, await this.doDispatch(tx, ctx, transfer));
    });
  }

  async receive(
    ctx: TenantContext,
    id: string,
    dto: ReceiveTransferDto,
  ): Promise<StockTransferDto> {
    return this.prisma.transaction(async (tx) => {
      const transfer = await this.lockTransfer(tx, ctx, id);
      await this.access.warehouse(ctx, transfer.destinationWarehouseId, tx);
      if (transfer.status !== 'IN_TRANSIT' && transfer.status !== 'PARTIALLY_RECEIVED') {
        throw AppException.invalidTransition(transfer.status, 'PARTIALLY_RECEIVED');
      }

      const lines = new Map(transfer.items.map((i) => [i.variantId, { ...i }]));
      for (const item of dto.items) {
        const line = lines.get(item.variantId);
        if (!line)
          throw AppException.badRequest('Variant is not part of this transfer', [
            { variantId: item.variantId },
          ]);
        const remaining = line.quantity - line.receivedQuantity;
        if (item.quantity > remaining) {
          throw AppException.badRequest('Received quantity exceeds the quantity in transit', [
            { variantId: item.variantId, remaining, received: item.quantity },
          ]);
        }
        line.receivedQuantity += item.quantity;
      }

      const sorted = StockLedgerService.sortKeys(
        dto.items.map((i) => ({ ...i, warehouseId: transfer.destinationWarehouseId })),
      );
      for (const item of sorted) {
        await this.ledger.applyMovement(tx, {
          tenantId: ctx.tenantId,
          warehouseId: transfer.destinationWarehouseId,
          variantId: item.variantId,
          quantity: item.quantity,
          type: 'TRANSFER_IN',
          referenceType: 'stock_transfer',
          referenceId: transfer.id,
          actorId: ctx.userId,
        });
        const line = lines.get(item.variantId)!;
        await tx.stockTransferItem.update({
          where: { id: line.id },
          data: { receivedQuantity: line.receivedQuantity },
        });
      }

      const status = statusAfterReceipt([...lines.values()]);
      assertTransition(transfer.status, status);
      const updated = await tx.stockTransfer.update({
        where: { id: transfer.id },
        data: { status, completedAt: status === 'COMPLETED' ? new Date() : null },
        include: { items: true },
      });
      await this.audit.record(
        {
          action: 'inventory.transfer_received',
          entityType: 'stock_transfer',
          entityId: transfer.id,
          metadata: { items: dto.items, status },
        },
        tx,
      );
      return this.toDto(tx, updated);
    });
  }

  async cancel(ctx: TenantContext, id: string, reason?: string): Promise<StockTransferDto> {
    return this.prisma.transaction(async (tx) => {
      const transfer = await this.lockTransfer(tx, ctx, id);
      await this.access.warehouse(ctx, transfer.sourceWarehouseId, tx);
      assertTransition(transfer.status, 'CANCELLED');

      if (transfer.status !== 'DRAFT') {
        const returns = StockLedgerService.sortKeys(
          transfer.items
            .map((i) => ({
              variantId: i.variantId,
              quantity: i.quantity - i.receivedQuantity,
              warehouseId: transfer.sourceWarehouseId,
            }))
            .filter((i) => i.quantity > 0),
        );
        for (const item of returns) {
          await this.ledger.applyMovement(tx, {
            tenantId: ctx.tenantId,
            warehouseId: transfer.sourceWarehouseId,
            variantId: item.variantId,
            quantity: item.quantity,
            type: 'TRANSFER_CANCEL_RETURN',
            referenceType: 'stock_transfer',
            referenceId: transfer.id,
            note: reason,
            actorId: ctx.userId,
          });
        }
      }
      const updated = await tx.stockTransfer.update({
        where: { id: transfer.id },
        data: { status: 'CANCELLED', cancelledAt: new Date() },
        include: { items: true },
      });
      await this.audit.record(
        {
          action: 'inventory.transfer_cancelled',
          entityType: 'stock_transfer',
          entityId: transfer.id,
          metadata: { reason, from: transfer.status },
        },
        tx,
      );
      return this.toDto(tx, updated);
    });
  }

  async get(ctx: TenantContext, id: string): Promise<StockTransferDto> {
    const transfer = await this.prisma.stockTransfer.findFirst({
      where: { id, tenantId: ctx.tenantId },
      include: { items: true },
    });
    if (!transfer) throw AppException.notFound('Transfer');
    await this.assertVisible(ctx, transfer);
    return this.toDto(this.prisma, transfer);
  }

  async list(ctx: TenantContext, q: ListTransfersDto): Promise<Paginated<StockTransferDto>> {
    const { page, pageSize, skip, take } = q.pagination;
    const accessible = await this.access.accessibleWarehouseIds(ctx);
    const search = q.search?.trim();
    const where: Prisma.StockTransferWhereInput = {
      tenantId: ctx.tenantId,
      status: q.status,
      number: search ? { contains: search, mode: 'insensitive' } : undefined,
      ...(accessible
        ? {
            OR: [
              { sourceWarehouseId: { in: accessible } },
              { destinationWarehouseId: { in: accessible } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.stockTransfer.findMany({
        where,
        include: { items: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take,
      }),
      this.prisma.stockTransfer.count({ where }),
    ]);
    return new Paginated(await this.toDtos(this.prisma, rows), page, pageSize, total);
  }

  /** Goods may go to any active warehouse of the business, so these are not limited to branches. */
  destinations(ctx: TenantContext): Promise<TransferDestinationDto[]> {
    return this.prisma.warehouse.findMany({
      where: { tenantId: ctx.tenantId, isActive: true },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
  }

  private async toDto(
    client: Tx | PrismaService,
    transfer: TransferWithItems,
  ): Promise<StockTransferDto> {
    return (await this.toDtos(client, [transfer]))[0];
  }

  /** Adds the names. The other warehouse may be in a branch the member cannot open. */
  private async toDtos(
    client: Tx | PrismaService,
    transfers: TransferWithItems[],
  ): Promise<StockTransferDto[]> {
    if (!transfers.length) return [];
    const { tenantId } = transfers[0];
    const unique = (ids: string[]) => ({ in: [...new Set(ids)] });
    const warehouses = await client.warehouse.findMany({
      where: {
        tenantId,
        id: unique(transfers.flatMap((t) => [t.sourceWarehouseId, t.destinationWarehouseId])),
      },
      select: { id: true, name: true },
    });
    const variants = await client.productVariant.findMany({
      where: {
        tenantId,
        id: unique(transfers.flatMap((t) => t.items.map((i) => i.variantId))),
      },
      select: { id: true, sku: true, name: true, product: { select: { name: true } } },
    });
    const warehouseName = new Map(warehouses.map((w) => [w.id, w.name]));
    const variant = new Map(variants.map((v) => [v.id, v]));
    return transfers.map((t) => ({
      id: t.id,
      number: t.number,
      sourceWarehouseId: t.sourceWarehouseId,
      sourceWarehouseName: warehouseName.get(t.sourceWarehouseId) ?? '',
      destinationWarehouseId: t.destinationWarehouseId,
      destinationWarehouseName: warehouseName.get(t.destinationWarehouseId) ?? '',
      status: t.status,
      note: t.note,
      items: t.items.map((i) => ({
        variantId: i.variantId,
        sku: variant.get(i.variantId)?.sku ?? '',
        productName: variant.get(i.variantId)?.product.name ?? '',
        variantName: variant.get(i.variantId)?.name ?? '',
        quantity: i.quantity,
        receivedQuantity: i.receivedQuantity,
      })),
      createdAt: t.createdAt.toISOString(),
      dispatchedAt: t.dispatchedAt?.toISOString() ?? null,
      completedAt: t.completedAt?.toISOString() ?? null,
      cancelledAt: t.cancelledAt?.toISOString() ?? null,
    }));
  }

  private async doDispatch(
    tx: Tx,
    ctx: TenantContext,
    transfer: TransferWithItems,
  ): Promise<TransferWithItems> {
    assertTransition(transfer.status, 'IN_TRANSIT');
    const lines = StockLedgerService.sortKeys(
      transfer.items.map((i) => ({ ...i, warehouseId: transfer.sourceWarehouseId })),
    );
    for (const item of lines) {
      await this.ledger.applyMovement(tx, {
        tenantId: ctx.tenantId,
        warehouseId: transfer.sourceWarehouseId,
        variantId: item.variantId,
        quantity: -item.quantity,
        type: 'TRANSFER_OUT',
        referenceType: 'stock_transfer',
        referenceId: transfer.id,
        actorId: ctx.userId,
      });
    }
    const updated = await tx.stockTransfer.update({
      where: { id: transfer.id },
      data: { status: 'IN_TRANSIT', dispatchedAt: new Date() },
      include: { items: true },
    });
    await this.audit.record(
      {
        action: 'inventory.transfer_dispatched',
        entityType: 'stock_transfer',
        entityId: transfer.id,
      },
      tx,
    );
    return updated;
  }

  /** Row-locks the transfer so concurrent state changes are serialized. */
  private async lockTransfer(tx: Tx, ctx: TenantContext, id: string): Promise<TransferWithItems> {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM stock_transfers WHERE id = ${id}::uuid AND tenant_id = ${ctx.tenantId}::uuid FOR UPDATE`;
    if (locked.length === 0) throw AppException.notFound('Transfer');
    return tx.stockTransfer.findUniqueOrThrow({ where: { id }, include: { items: true } });
  }

  private async assertVisible(ctx: TenantContext, t: StockTransfer) {
    const accessible = await this.access.accessibleWarehouseIds(ctx);
    if (
      accessible &&
      !accessible.includes(t.sourceWarehouseId) &&
      !accessible.includes(t.destinationWarehouseId)
    ) {
      throw AppException.notFound('Transfer');
    }
  }
}
