import { type AddressDto, type Courier, type ShipmentStatus } from '@zylvexa/contracts';

/** A business's own keys at a courier, in the clear. Never log them. */
export interface CourierKeys {
  apiKey: string;
  secretKey: string;
}

export interface ParcelRequest {
  /** Our unique name for the parcel. The courier refuses a second one with the same name. */
  reference: string;
  recipient: AddressDto;
  /** What the courier collects from the customer. */
  codAmount: string;
  itemCount: number;
}

export type CourierBooking =
  | { state: 'BOOKED'; trackingNumber: string | null; trackingUrl: string | null }
  | { state: 'REFUSED'; reason: string };

export interface CourierState {
  /** Null when the courier's word means nothing to us. */
  status: Extract<
    ShipmentStatus,
    'BOOKED' | 'IN_TRANSIT' | 'PARTLY_DELIVERED' | 'DELIVERED' | 'RETURNED'
  > | null;
  /** The courier's own word. */
  courierStatus: string;
}

/**
 * A courier. Adapters translate; they never touch orders, stock or the database. They throw
 * ProviderUnavailableError when nobody knows whether the request was carried out.
 */
export interface CourierAdapter {
  readonly courier: Courier;
  readonly name: string;
  readonly currency: string;
  /** False when the courier says that these keys are wrong. */
  accepts(keys: CourierKeys): Promise<boolean>;
  /** Why this address cannot be used, or null. Asked before anything is saved. */
  refuses(recipient: AddressDto): string | null;
  book(keys: CourierKeys, parcel: ParcelRequest): Promise<CourierBooking>;
  /** Null when the courier does not know the parcel. */
  find(keys: CourierKeys, reference: string): Promise<CourierState | null>;
}
