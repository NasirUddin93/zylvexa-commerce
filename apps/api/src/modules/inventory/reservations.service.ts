import { Injectable, Logger } from '@nestjs/common';
import { type StockReservation } from '@prisma/client';
import { type StockReservationDto } from '@zylvexa/contracts';
import { type TenantContext } from '../../common/context/tenant-context';
import { AppException } from '../../common/errors/app.exception';
import { Paginated } from '../../common/http/paginated';
import { PrismaService, type Tx } from '../../database/prisma.service';
import { type CreateReservationDto, type ListReservationsDto } from './dto/inventory.dto';
import { InventoryAccessService } from './inventory-access.service';
import { StockLedgerService } from './stock-ledger.service';

function toDto(r: StockReservation): StockReservationDto {
  return {
    id: r.id,
    warehouseId: r.warehouseId,
    variantId: r.variantId,
    quantity: r.quantity,
    status: r.status,
    referenceType: r.referenceType,
    referenceId: r.referenceId,
    expiresAt: r.expiresAt.toISOString(),
  };
}

/**
 * Stock reservations hold available stock for pending orders/sales. They are released
 * explicitly, consumed (turning into a real stock movement), or expired by the worker.
 */
@Injectable()
export class ReservationsService {
  private readonly logger = new Logger(ReservationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: StockLedgerService,
    private readonly access: InventoryAccessService,
  ) {}

  async create(ctx: TenantContext, dto: CreateReservationDto): Promise<StockReservationDto> {
    await this.access.warehouse(ctx, dto.warehouseId);
    await this.access.stockVariants(ctx, [dto.variantId]);
    return this.prisma.transaction(async (tx) => {
      await this.ledger.reserve(
        tx,
        { tenantId: ctx.tenantId, warehouseId: dto.warehouseId, variantId: dto.variantId },
        dto.quantity,
      );
      const reservation = await tx.stockReservation.create({
        data: {
          tenantId: ctx.tenantId,
          warehouseId: dto.warehouseId,
          variantId: dto.variantId,
          quantity: dto.quantity,
          referenceType: dto.referenceType,
          referenceId: dto.referenceId,
          expiresAt: new Date(Date.now() + (dto.ttlMinutes ?? 15) * 60_000),
        },
      });
      return toDto(reservation);
    });
  }

  async release(ctx: TenantContext, id: string): Promise<StockReservationDto> {
    return this.prisma.transaction(async (tx) => {
      const reservation = await this.lockActive(tx, ctx, id, 'RELEASED');
      await this.ledger.release(tx, reservation, reservation.quantity);
      return toDto(
        await tx.stockReservation.update({ where: { id }, data: { status: 'RELEASED' } }),
      );
    });
  }

  /** Converts the reservation into an actual stock deduction (e.g. order shipped / sale completed). */
  async consume(ctx: TenantContext, id: string): Promise<StockReservationDto> {
    return this.prisma.transaction(async (tx) => {
      const reservation = await this.lockActive(tx, ctx, id, 'CONSUMED');
      await this.ledger.applyMovement(tx, {
        tenantId: reservation.tenantId,
        warehouseId: reservation.warehouseId,
        variantId: reservation.variantId,
        quantity: -reservation.quantity,
        releaseReserved: reservation.quantity,
        type: 'RESERVATION_CONSUMED',
        referenceType: reservation.referenceType,
        note: `reservation ${reservation.id} for ${reservation.referenceType}:${reservation.referenceId}`,
        actorId: ctx.userId,
      });
      return toDto(
        await tx.stockReservation.update({ where: { id }, data: { status: 'CONSUMED' } }),
      );
    });
  }

  async list(ctx: TenantContext, q: ListReservationsDto): Promise<Paginated<StockReservationDto>> {
    const { page, pageSize, skip, take } = q.pagination;
    const accessible = await this.access.accessibleWarehouseIds(ctx);
    const where = {
      tenantId: ctx.tenantId,
      status: q.status,
      variantId: q.variantId,
      warehouseId: accessible ? { in: accessible } : undefined,
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.stockReservation.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take }),
      this.prisma.stockReservation.count({ where }),
    ]);
    return new Paginated(rows.map(toDto), page, pageSize, total);
  }

  /**
   * Releases expired reservations (run by the worker). Each reservation is handled in its own
   * transaction and re-checked under lock, so the job is idempotent and safe to run concurrently.
   */
  async expireDue(limit = 200): Promise<number> {
    const due = await this.prisma.stockReservation.findMany({
      where: { status: 'ACTIVE', expiresAt: { lt: new Date() } },
      select: { id: true },
      take: limit,
      orderBy: { expiresAt: 'asc' },
    });
    let expired = 0;
    for (const { id } of due) {
      const done = await this.prisma.transaction(async (tx) => {
        const rows = await tx.$queryRaw<StockReservationRow[]>`
          SELECT id, tenant_id, warehouse_id, variant_id, quantity FROM stock_reservations
          WHERE id = ${id}::uuid AND status = 'ACTIVE' AND expires_at < now() FOR UPDATE SKIP LOCKED`;
        const row = rows[0];
        if (!row) return false;
        await this.ledger.release(
          tx,
          { tenantId: row.tenant_id, warehouseId: row.warehouse_id, variantId: row.variant_id },
          row.quantity,
        );
        await tx.stockReservation.update({ where: { id }, data: { status: 'EXPIRED' } });
        return true;
      });
      if (done) expired++;
    }
    if (expired > 0) this.logger.log(`Expired ${expired} stock reservation(s)`);
    return expired;
  }

  private async lockActive(
    tx: Tx,
    ctx: TenantContext,
    id: string,
    target: string,
  ): Promise<StockReservation> {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM stock_reservations WHERE id = ${id}::uuid AND tenant_id = ${ctx.tenantId}::uuid FOR UPDATE`;
    if (rows.length === 0) throw AppException.notFound('Reservation');
    const reservation = await tx.stockReservation.findUniqueOrThrow({ where: { id } });
    await this.access.warehouse(ctx, reservation.warehouseId, tx);
    if (reservation.status !== 'ACTIVE')
      throw AppException.invalidTransition(reservation.status, target);
    return reservation;
  }
}

interface StockReservationRow {
  id: string;
  tenant_id: string;
  warehouse_id: string;
  variant_id: string;
  quantity: number;
}
