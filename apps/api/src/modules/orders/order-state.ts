import { type OrderStatus } from '@zylvexa/contracts';
import { AppException } from '../../common/errors/app.exception';

/**
 * Allowed order transitions. Stock is held from PENDING, leaves the ledger on SHIPPED and is
 * released on CANCELLED, so an order that has shipped can no longer be cancelled: its parcel is
 * delivered or the delivery fails. Returns arrive with refunds in Phase 6.
 */
export const ORDER_TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  PENDING: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['PROCESSING', 'CANCELLED'],
  PROCESSING: ['READY_TO_SHIP', 'CANCELLED'],
  READY_TO_SHIP: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['DELIVERED', 'FAILED'],
  DELIVERED: [],
  CANCELLED: [],
  FAILED: [],
  RETURNED: [],
  PARTIALLY_RETURNED: [],
};

export function assertOrderTransition(from: OrderStatus, to: OrderStatus): void {
  if (!ORDER_TRANSITIONS[from].includes(to)) throw AppException.invalidTransition(from, to);
}

/** Customers can change their mind until the store confirms. After that only staff can cancel. */
export function canCustomerCancel(status: OrderStatus): boolean {
  return status === 'PENDING';
}
