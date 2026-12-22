import { HttpStatus, Injectable } from '@nestjs/common';
import { type InventoryMovementType } from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { uuidv7 } from '../../common/utils/uuid';
import { type Tx } from '../../database/prisma.service';
import { OutboxService } from '../../infrastructure/outbox/outbox.service';

export interface BalanceKey {
  tenantId: string;
  warehouseId: string;
  variantId: string;
}

export interface MovementInput extends BalanceKey {
  /** Signed, non-zero change to on-hand stock. */
  quantity: number;
  type: InventoryMovementType;
  referenceType?: string;
  referenceId?: string;
  note?: string;
  actorId?: string | null;
  /** Reserved units consumed by this movement (e.g. fulfilling a reservation). */
  releaseReserved?: number;
}

export interface BalanceState {
  onHand: number;
  reserved: number;
}

/**
 * The only code path allowed to change stock.
 *
 * Every change runs inside the caller's transaction and:
 *   1. locks the balance row (SELECT … FOR UPDATE), creating it if needed,
 *   2. checks availability (on_hand − reserved) so concurrent sales cannot oversell,
 *   3. updates the balance projection, and
 *   4. appends an immutable inventory_movements row with the resulting balance.
 * Database CHECK constraints are the final guard against negative stock.
 *
 * Callers touching several balances must lock them in a stable order (see sortKeys) to avoid deadlocks.
 */
@Injectable()
export class StockLedgerService {
  constructor(private readonly outbox: OutboxService) {}

  static sortKeys<T extends { warehouseId: string; variantId: string }>(items: T[]): T[] {
    return [...items].sort((a, b) =>
      a.warehouseId === b.warehouseId
        ? a.variantId.localeCompare(b.variantId)
        : a.warehouseId.localeCompare(b.warehouseId),
    );
  }

  async lock(tx: Tx, key: BalanceKey): Promise<BalanceState> {
    await tx.$executeRaw`
      INSERT INTO inventory_balances (id, tenant_id, warehouse_id, variant_id, on_hand, reserved, updated_at)
      VALUES (${uuidv7()}::uuid, ${key.tenantId}::uuid, ${key.warehouseId}::uuid, ${key.variantId}::uuid, 0, 0, now())
      ON CONFLICT (tenant_id, warehouse_id, variant_id) DO NOTHING`;
    const rows = await tx.$queryRaw<{ on_hand: number; reserved: number }[]>`
      SELECT on_hand, reserved FROM inventory_balances
      WHERE tenant_id = ${key.tenantId}::uuid AND warehouse_id = ${key.warehouseId}::uuid AND variant_id = ${key.variantId}::uuid
      FOR UPDATE`;
    return { onHand: rows[0].on_hand, reserved: rows[0].reserved };
  }

  async applyMovement(
    tx: Tx,
    input: MovementInput,
  ): Promise<BalanceState & { movementId: string }> {
    if (!Number.isInteger(input.quantity) || input.quantity === 0) {
      throw AppException.badRequest('Movement quantity must be a non-zero integer');
    }
    const release = input.releaseReserved ?? 0;
    const before = await this.lock(tx, input);
    if (release < 0 || release > before.reserved) {
      throw AppException.conflict('Cannot release more stock than is reserved');
    }

    const availableBefore = before.onHand - before.reserved;
    if (input.quantity < 0 && -input.quantity > availableBefore + release) {
      throw insufficientStock(input, availableBefore + release, -input.quantity);
    }

    const after: BalanceState = {
      onHand: before.onHand + input.quantity,
      reserved: before.reserved - release,
    };
    await this.writeBalance(tx, input, after);
    const movement = await tx.inventoryMovement.create({
      data: {
        tenantId: input.tenantId,
        warehouseId: input.warehouseId,
        variantId: input.variantId,
        type: input.type,
        quantity: input.quantity,
        balanceAfter: after.onHand,
        referenceType: input.referenceType ?? null,
        referenceId: input.referenceId ?? null,
        note: input.note ?? null,
        actorId: input.actorId ?? null,
      },
    });
    await this.checkLowStock(tx, input, availableBefore, after.onHand - after.reserved);
    return { ...after, movementId: movement.id };
  }

  /** Holds available stock without changing on-hand quantity. */
  async reserve(tx: Tx, key: BalanceKey, quantity: number): Promise<BalanceState> {
    const before = await this.lock(tx, key);
    const available = before.onHand - before.reserved;
    if (quantity > available) throw insufficientStock(key, available, quantity);
    const after = { onHand: before.onHand, reserved: before.reserved + quantity };
    await this.writeBalance(tx, key, after);
    await this.checkLowStock(tx, key, available, available - quantity);
    return after;
  }

  async release(tx: Tx, key: BalanceKey, quantity: number): Promise<BalanceState> {
    const before = await this.lock(tx, key);
    if (quantity > before.reserved)
      throw AppException.conflict('Cannot release more stock than is reserved');
    const after = { onHand: before.onHand, reserved: before.reserved - quantity };
    await this.writeBalance(tx, key, after);
    return after;
  }

  private async writeBalance(tx: Tx, key: BalanceKey, state: BalanceState) {
    await tx.inventoryBalance.update({
      where: {
        tenantId_warehouseId_variantId: {
          tenantId: key.tenantId,
          warehouseId: key.warehouseId,
          variantId: key.variantId,
        },
      },
      data: { onHand: state.onHand, reserved: state.reserved },
    });
  }

  /** Emits a low-stock event only when availability crosses the threshold downward. */
  private async checkLowStock(
    tx: Tx,
    key: BalanceKey,
    availableBefore: number,
    availableAfter: number,
  ) {
    if (availableAfter >= availableBefore) return;
    const variant = await tx.productVariant.findUnique({
      where: { id: key.variantId },
      select: { lowStockThreshold: true, sku: true },
    });
    const threshold = variant?.lowStockThreshold ?? 0;
    if (threshold > 0 && availableBefore > threshold && availableAfter <= threshold) {
      await this.outbox.publish(
        tx,
        'inventory.low_stock',
        {
          warehouseId: key.warehouseId,
          variantId: key.variantId,
          sku: variant?.sku,
          available: availableAfter,
          threshold,
        },
        key.tenantId,
      );
    }
  }
}

function insufficientStock(key: BalanceKey, available: number, requested: number) {
  return new AppException('INSUFFICIENT_STOCK', 'Not enough stock available', HttpStatus.CONFLICT, [
    {
      warehouseId: key.warehouseId,
      variantId: key.variantId,
      available: Math.max(available, 0),
      requested,
    },
  ]);
}
