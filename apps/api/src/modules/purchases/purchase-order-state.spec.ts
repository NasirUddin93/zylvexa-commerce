import {
  assertOrderTransition,
  orderStatusAfterReceipt,
  PURCHASE_ORDER_TRANSITIONS,
} from './purchase-order-state';

describe('purchase order state machine', () => {
  it('requires approval before goods can be received', () => {
    expect(() => assertOrderTransition('DRAFT', 'APPROVED')).toThrow();
    expect(() => assertOrderTransition('DRAFT', 'PARTIALLY_RECEIVED')).toThrow();
    expect(() => assertOrderTransition('PENDING_APPROVAL', 'PARTIALLY_RECEIVED')).toThrow();
    expect(() => assertOrderTransition('APPROVED', 'PARTIALLY_RECEIVED')).not.toThrow();
  });

  it('closes rather than cancels once goods have arrived', () => {
    expect(() => assertOrderTransition('PARTIALLY_RECEIVED', 'CANCELLED')).toThrow(
      'Cannot move from PARTIALLY_RECEIVED to CANCELLED',
    );
    expect(() => assertOrderTransition('PARTIALLY_RECEIVED', 'CLOSED')).not.toThrow();
  });

  it('treats RECEIVED, CLOSED and CANCELLED as terminal', () => {
    for (const status of ['RECEIVED', 'CLOSED', 'CANCELLED'] as const) {
      expect(PURCHASE_ORDER_TRANSITIONS[status]).toEqual([]);
    }
  });

  it('derives the status after a receipt', () => {
    const full = { quantity: 5, receivedQuantity: 5 };
    expect(orderStatusAfterReceipt([full, full])).toBe('RECEIVED');
    expect(orderStatusAfterReceipt([full, { quantity: 5, receivedQuantity: 0 }])).toBe(
      'PARTIALLY_RECEIVED',
    );
  });
});
