import { type Shipment } from '@prisma/client';
import { type ShipmentStatus } from '@zylvexa/contracts';

const MINUTE_MS = 60_000;
/** A parcel on its way for longer than this is probably lost. */
const OVERDUE_MS = 14 * 24 * 60 * MINUTE_MS;

/** Parcels that are not over yet. An order has at most one, which a unique index guards too. */
export const OPEN_SHIPMENTS = [
  'BOOKING',
  'BOOKED',
  'IN_TRANSIT',
  'PARTLY_DELIVERED',
] as const satisfies readonly ShipmentStatus[];

export const isOpenShipment = (status: ShipmentStatus) =>
  (OPEN_SHIPMENTS as readonly ShipmentStatus[]).includes(status);

/** Staff must look the parcel up at the courier, because nobody else can tell what happened. */
export function shipmentNeedsCheck(
  s: Pick<Shipment, 'courier' | 'status' | 'createdAt'>,
  now = Date.now(),
): boolean {
  const age = now - s.createdAt.getTime();
  if (s.status === 'PARTLY_DELIVERED') return true;
  // Within the first minute the booking may still be running.
  if (s.status === 'BOOKING') return age > MINUTE_MS;
  return s.courier !== 'OTHER' && s.status === 'IN_TRANSIT' && age > OVERDUE_MS;
}
