import { Injectable } from '@nestjs/common';
import { type AddressDto } from '@zylvexa/contracts';
import { ProviderUnavailableError } from '../../../common/errors/provider-unavailable.error';
import { AppConfigService } from '../../../config/app-config.service';
import { MetricsService } from '../../../infrastructure/metrics/metrics.service';
import {
  type CourierAdapter,
  type CourierBooking,
  type CourierKeys,
  type CourierState,
  type ParcelRequest,
} from './courier';

const TIMEOUT_MS = 20_000;

type Json = Record<string, unknown>;

/** Only a parcel that was handed over or came back is final; "approval pending" is not. */
const STATUS: Record<string, CourierState['status']> = {
  in_review: 'BOOKED',
  pending: 'IN_TRANSIT',
  hold: 'IN_TRANSIT',
  delivered_approval_pending: 'IN_TRANSIT',
  partial_delivered_approval_pending: 'IN_TRANSIT',
  cancelled_approval_pending: 'IN_TRANSIT',
  unknown_approval_pending: 'IN_TRANSIT',
  delivered: 'DELIVERED',
  partial_delivered: 'PARTLY_DELIVERED',
  cancelled: 'RETURNED',
};

const text = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '';

/** Bangladeshi mobile number with 11 digits, or null. */
export function localPhone(phone: string): string | null {
  const digits = phone.replace(/\D/g, '').replace(/^(00)?880?(?=1\d{9}$)/, '0');
  return /^01\d{9}$/.test(digits) ? digits : null;
}

/**
 * Steadfast Courier. It has no test system: every booking on a real account is a real parcel. The
 * field names and statuses come from published client libraries, because Steadfast shows its
 * documentation to merchants only.
 */
@Injectable()
export class SteadfastCourier implements CourierAdapter {
  readonly courier = 'STEADFAST';
  readonly name = 'Steadfast';
  readonly currency = 'BDT';

  constructor(
    private readonly config: AppConfigService,
    private readonly metrics: MetricsService,
  ) {}

  refuses(recipient: AddressDto): string | null {
    if (recipient.countryCode !== 'BD') return 'Steadfast delivers in Bangladesh only';
    if (!localPhone(recipient.phone)) {
      return 'Steadfast needs a Bangladeshi mobile number with 11 digits';
    }
    return null;
  }

  /** Asks for the balance, because that changes nothing. They count wrong keys, so ask rarely. */
  async accepts(keys: CourierKeys): Promise<boolean> {
    const { status } = await this.call(keys, '/get_balance');
    if (status === 401 || status === 403) return false;
    if (status === 200) return true;
    throw new ProviderUnavailableError(`Steadfast gave an unusable answer (HTTP ${status})`);
  }

  async book(keys: CourierKeys, parcel: ParcelRequest): Promise<CourierBooking> {
    const { recipient: to } = parcel;
    const address = [to.line1, to.line2, to.city, to.region, to.postalCode];
    const { status, json } = await this.call(keys, '/create_order', {
      invoice: parcel.reference,
      recipient_name: to.recipientName.slice(0, 100),
      recipient_phone: localPhone(to.phone),
      recipient_address: address.filter(Boolean).join(', ').slice(0, 250),
      cod_amount: Number(parcel.codAmount),
      item_description: `${parcel.itemCount} item(s)`,
    });
    const consignment = json.consignment as Json | undefined;
    if (consignment && text(consignment.consignment_id)) {
      const code = text(consignment.tracking_code).slice(0, 100) || null;
      return {
        state: 'BOOKED',
        trackingNumber: code,
        trackingUrl: code && `https://steadfast.com.bd/t/${encodeURIComponent(code)}`,
      };
    }
    // They checked the request and said no, so there is no parcel.
    if ([400, 401, 403, 422].includes(status) || Number(json.status) === 400) {
      return { state: 'REFUSED', reason: this.reason(status, json) };
    }
    throw new ProviderUnavailableError(`Steadfast gave an unusable answer (HTTP ${status})`);
  }

  async find(keys: CourierKeys, reference: string): Promise<CourierState | null> {
    const { status, json } = await this.call(
      keys,
      `/status_by_invoice/${encodeURIComponent(reference)}`,
    );
    const courierStatus = text(json.delivery_status).trim().toLowerCase().slice(0, 60);
    if (courierStatus) return { status: STATUS[courierStatus] ?? null, courierStatus };
    if (status === 404) return null;
    throw new ProviderUnavailableError(`Steadfast gave an unusable answer (HTTP ${status})`);
  }

  private reason(status: number, json: Json): string {
    if (status === 401 || status === 403) return 'Steadfast did not accept your API keys';
    const errors = Object.values((json.errors as Json | undefined) ?? {}).flat();
    const said = [...errors, json.message].map(text).filter(Boolean).join(' ');
    return `Steadfast refused the parcel${said ? `: ${said}` : ''}`.slice(0, 500);
  }

  private async call(
    { apiKey, secretKey }: CourierKeys,
    path: string,
    body?: object,
  ): Promise<{ status: number; json: Json }> {
    try {
      const res = await this.metrics.providerRequest('steadfast', () =>
        fetch(`${this.config.get('STEADFAST_API_URL')}${path}`, {
          method: body ? 'POST' : 'GET',
          headers: {
            'Api-Key': apiKey,
            'Secret-Key': secretKey,
            'content-type': 'application/json',
            accept: 'application/json',
          },
          body: body && JSON.stringify(body),
          redirect: 'error',
          signal: AbortSignal.timeout(TIMEOUT_MS),
        }),
      );
      const json: unknown = await res.json().catch(() => null);
      return { status: res.status, json: json && typeof json === 'object' ? (json as Json) : {} };
    } catch {
      throw new ProviderUnavailableError('Steadfast did not answer');
    }
  }
}
