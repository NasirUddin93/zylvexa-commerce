import { ORDER_STATUSES } from '@zylvexa/contracts';
import { assertOrderTransition, canCustomerCancel, ORDER_TRANSITIONS } from './order-state';

describe('order state machine', () => {
  it('walks the lifecycle one step at a time', () => {
    const path = [
      'PENDING',
      'CONFIRMED',
      'PROCESSING',
      'READY_TO_SHIP',
      'SHIPPED',
      'DELIVERED',
    ] as const;
    for (let i = 1; i < path.length; i++) {
      expect(() => assertOrderTransition(path[i - 1], path[i])).not.toThrow();
      expect(() => assertOrderTransition(path[i], path[i - 1])).toThrow();
    }
    expect(() => assertOrderTransition('PENDING', 'SHIPPED')).toThrow(
      'Cannot move from PENDING to SHIPPED',
    );
  });

  it('can be cancelled until the goods leave the warehouse', () => {
    const cancellable = ORDER_STATUSES.filter((s) => ORDER_TRANSITIONS[s].includes('CANCELLED'));
    expect(cancellable).toEqual(['PENDING', 'CONFIRMED', 'PROCESSING', 'READY_TO_SHIP']);
  });

  it('fails only orders that were on their way', () => {
    const failing = ORDER_STATUSES.filter((s) => ORDER_TRANSITIONS[s].includes('FAILED'));
    expect(failing).toEqual(['SHIPPED']);
  });

  it('repeating a step is refused, so stock cannot leave twice', () => {
    for (const status of ORDER_STATUSES) {
      expect(() => assertOrderTransition(status, status)).toThrow();
    }
  });

  it('lets customers cancel only until the store confirms', () => {
    expect(ORDER_STATUSES.filter(canCustomerCancel)).toEqual(['PENDING']);
  });
});
