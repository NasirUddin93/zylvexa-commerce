import { StockLedgerService } from './stock-ledger.service';

function fakeTx(balance: { on_hand: number; reserved: number }, lowStockThreshold = 0) {
  return {
    $executeRaw: jest.fn().mockResolvedValue(1),
    $queryRaw: jest.fn().mockResolvedValue([balance]),
    inventoryBalance: { update: jest.fn().mockResolvedValue({}) },
    inventoryMovement: { create: jest.fn().mockResolvedValue({ id: 'mv-1' }) },
    productVariant: {
      findUnique: jest.fn().mockResolvedValue({ lowStockThreshold, sku: 'SKU-1' }),
    },
  };
}

const key = { tenantId: 't1', warehouseId: 'w1', variantId: 'v1' };

describe('StockLedgerService', () => {
  const outbox = { publish: jest.fn() };
  const ledger = new StockLedgerService(outbox as never);

  beforeEach(() => outbox.publish.mockReset());

  it('writes the balance and an immutable movement with the resulting on-hand quantity', async () => {
    const tx = fakeTx({ on_hand: 10, reserved: 0 });
    const result = await ledger.applyMovement(tx as never, {
      ...key,
      quantity: -4,
      type: 'ADJUSTMENT_OUT',
    });
    expect(result).toEqual({ onHand: 6, reserved: 0, movementId: 'mv-1' });
    expect(tx.inventoryBalance.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { onHand: 6, reserved: 0 } }),
    );
    expect(tx.inventoryMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ quantity: -4, balanceAfter: 6, type: 'ADJUSTMENT_OUT' }),
    });
  });

  it('never sells reserved stock', async () => {
    const tx = fakeTx({ on_hand: 10, reserved: 8 });
    await expect(
      ledger.applyMovement(tx as never, { ...key, quantity: -3, type: 'SALE' }),
    ).rejects.toMatchObject({
      code: 'INSUFFICIENT_STOCK',
    });
    expect(tx.inventoryBalance.update).not.toHaveBeenCalled();
    expect(tx.inventoryMovement.create).not.toHaveBeenCalled();
  });

  it('lets a reservation consume its own reserved units', async () => {
    const tx = fakeTx({ on_hand: 10, reserved: 8 });
    const result = await ledger.applyMovement(tx as never, {
      ...key,
      quantity: -8,
      releaseReserved: 8,
      type: 'RESERVATION_CONSUMED',
    });
    expect(result).toMatchObject({ onHand: 2, reserved: 0 });
  });

  it('rejects zero and fractional quantities', async () => {
    const tx = fakeTx({ on_hand: 10, reserved: 0 });
    await expect(
      ledger.applyMovement(tx as never, { ...key, quantity: 0, type: 'ADJUSTMENT_IN' }),
    ).rejects.toThrow();
    await expect(
      ledger.applyMovement(tx as never, { ...key, quantity: 1.5, type: 'ADJUSTMENT_IN' }),
    ).rejects.toThrow();
  });

  it('emits a low-stock event only when crossing the threshold', async () => {
    await ledger.applyMovement(fakeTx({ on_hand: 10, reserved: 0 }, 5) as never, {
      ...key,
      quantity: -5,
      type: 'SALE',
    });
    expect(outbox.publish).toHaveBeenCalledWith(
      expect.anything(),
      'inventory.low_stock',
      expect.objectContaining({ available: 5, threshold: 5 }),
      't1',
    );

    outbox.publish.mockReset();
    await ledger.applyMovement(fakeTx({ on_hand: 4, reserved: 0 }, 5) as never, {
      ...key,
      quantity: -1,
      type: 'SALE',
    });
    expect(outbox.publish).not.toHaveBeenCalled();
  });

  it('reserves only available stock', async () => {
    await expect(
      ledger.reserve(fakeTx({ on_hand: 5, reserved: 3 }) as never, key, 3),
    ).rejects.toMatchObject({ code: 'INSUFFICIENT_STOCK' });
    await expect(
      ledger.reserve(fakeTx({ on_hand: 5, reserved: 3 }) as never, key, 2),
    ).resolves.toEqual({ onHand: 5, reserved: 5 });
  });

  it('sorts lock keys deterministically to avoid deadlocks', () => {
    const sorted = StockLedgerService.sortKeys([
      { warehouseId: 'b', variantId: '1' },
      { warehouseId: 'a', variantId: '2' },
      { warehouseId: 'a', variantId: '1' },
    ]);
    expect(sorted.map((k) => k.warehouseId + k.variantId)).toEqual(['a1', 'a2', 'b1']);
  });
});
