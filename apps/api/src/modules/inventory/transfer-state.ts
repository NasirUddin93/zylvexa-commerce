import { type TransferStatus } from '@zylvexa/contracts';
import { AppException } from '../../common/errors/app.exception';

/** Allowed stock-transfer state transitions (plan §8.3). */
export const TRANSFER_TRANSITIONS: Readonly<Record<TransferStatus, readonly TransferStatus[]>> = {
  DRAFT: ['IN_TRANSIT', 'CANCELLED'],
  IN_TRANSIT: ['PARTIALLY_RECEIVED', 'COMPLETED', 'CANCELLED'],
  PARTIALLY_RECEIVED: ['PARTIALLY_RECEIVED', 'COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

export function canTransition(from: TransferStatus, to: TransferStatus): boolean {
  return TRANSFER_TRANSITIONS[from].includes(to);
}

export function assertTransition(from: TransferStatus, to: TransferStatus): void {
  if (!canTransition(from, to)) throw AppException.invalidTransition(from, to);
}

/** Status after a receipt, given each line's ordered and (new) received quantity. */
export function statusAfterReceipt(
  lines: { quantity: number; receivedQuantity: number }[],
): TransferStatus {
  return lines.every((l) => l.receivedQuantity >= l.quantity) ? 'COMPLETED' : 'PARTIALLY_RECEIVED';
}
