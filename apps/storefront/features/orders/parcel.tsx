import type { ShipmentTrackingDto } from '@zylvexa/contracts';

/** Who brings the parcel and how to follow it. */
export function Parcel({ shipment }: { shipment: ShipmentTrackingDto }) {
  const { courierName, trackingNumber, trackingUrl } = shipment;
  return (
    <p className="text-sm break-words">
      Delivered by {courierName}
      {trackingNumber ? `, tracking number ${trackingNumber}` : ''}.{' '}
      {trackingUrl ? (
        <a href={trackingUrl} target="_blank" rel="noreferrer" className="underline">
          Follow your parcel
        </a>
      ) : null}
    </p>
  );
}
