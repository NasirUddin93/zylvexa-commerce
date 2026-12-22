import { assertTransition, canTransition, statusAfterReceipt } from './transfer-state';

describe('transfer state machine', () => {
  it('allows the documented happy path', () => {
    expect(canTransition('DRAFT', 'IN_TRANSIT')).toBe(true);
    expect(canTransition('IN_TRANSIT', 'PARTIALLY_RECEIVED')).toBe(true);
    expect(canTransition('PARTIALLY_RECEIVED', 'COMPLETED')).toBe(true);
  });

  it('allows cancellation until completion', () => {
    expect(canTransition('DRAFT', 'CANCELLED')).toBe(true);
    expect(canTransition('IN_TRANSIT', 'CANCELLED')).toBe(true);
    expect(canTransition('PARTIALLY_RECEIVED', 'CANCELLED')).toBe(true);
    expect(canTransition('COMPLETED', 'CANCELLED')).toBe(false);
  });

  it('treats COMPLETED and CANCELLED as terminal', () => {
    expect(() => assertTransition('COMPLETED', 'IN_TRANSIT')).toThrow(
      'Cannot move from COMPLETED to IN_TRANSIT',
    );
    expect(() => assertTransition('CANCELLED', 'IN_TRANSIT')).toThrow();
  });

  it('cannot skip dispatch', () => {
    expect(canTransition('DRAFT', 'COMPLETED')).toBe(false);
  });

  it('derives status after a receipt', () => {
    expect(
      statusAfterReceipt([
        { quantity: 5, receivedQuantity: 5 },
        { quantity: 2, receivedQuantity: 2 },
      ]),
    ).toBe('COMPLETED');
    expect(
      statusAfterReceipt([
        { quantity: 5, receivedQuantity: 3 },
        { quantity: 2, receivedQuantity: 2 },
      ]),
    ).toBe('PARTIALLY_RECEIVED');
  });
});
