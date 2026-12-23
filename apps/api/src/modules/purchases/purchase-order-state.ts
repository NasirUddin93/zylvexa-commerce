import { type PurchaseOrderStatus } from '@zylvexa/contracts';
import { AppException } from '../../common/errors/app.exception';

/**
 * Allowed purchase-order transitions. Once goods have arrived an order can no longer be
 * cancelled; it is closed short instead, and received goods go back via a supplier return.
 */
export const PURCHASE_ORDER_TRANSITIONS: Readonly<
  Record<PurchaseOrderStatus, readonly PurchaseOrderStatus[]>
> = {
  DRAFT: ['PENDING_APPROVAL', 'CANCELLED'],
  PENDING_APPROVAL: ['APPROVED', 'DRAFT', 'CANCELLED'],
  APPROVED: ['PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED'],
  PARTIALLY_RECEIVED: ['PARTIALLY_RECEIVED', 'RECEIVED', 'CLOSED'],
  RECEIVED: [],
  CLOSED: [],
  CANCELLED: [],
};

export function assertOrderTransition(from: PurchaseOrderStatus, to: PurchaseOrderStatus): void {
  if (!PURCHASE_ORDER_TRANSITIONS[from].includes(to))
    throw AppException.invalidTransition(from, to);
}

export function orderStatusAfterReceipt(
  lines: { quantity: number; receivedQuantity: number }[],
): PurchaseOrderStatus {
  return lines.every((l) => l.receivedQuantity >= l.quantity) ? 'RECEIVED' : 'PARTIALLY_RECEIVED';
}
