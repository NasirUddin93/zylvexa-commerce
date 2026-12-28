import { ProviderUnavailableError } from '../../../common/errors/provider-unavailable.error';
import { Injectable } from '@nestjs/common';
import { roundMoney } from '@zylvexa/shared-utils';
import { createHash, randomUUID } from 'node:crypto';
import { safeEqual } from '../../../common/utils/crypto';
import { AppConfigService } from '../../../config/app-config.service';
import { MetricsService } from '../../../infrastructure/metrics/metrics.service';
import {
  type MerchantAccount,
  type PaymentProviderAdapter,
  type PaymentRequest,
  type ProviderCallback,
  type ProviderPayment,
  type ProviderRefund,
} from './payment-provider';

const LIVE_URL = 'https://securepay.sslcommerz.com';
const QUERY_PATH = '/validator/api/merchantTransIDvalidationAPI.php';
const TIMEOUT_MS = 20_000;

type Json = Record<string, unknown>;

/** Statuses of a payment that was made. VALIDATED: we have asked about it before. */
const PAID = ['VALID', 'VALIDATED'];
/** Statuses after which nothing was paid. INVALID: the provider does not know the reference. */
const NOT_PAID = [
  'FAILED',
  'CANCELLED',
  'EXPIRED',
  'UNATTEMPTED',
  'INVALID',
  'INVALID_TRANSACTION',
];

/** What we keep of a callback. Card numbers, even masked ones, are not our business. */
const STORED_FIELDS = [
  'tran_id',
  'status',
  'val_id',
  'bank_tran_id',
  'amount',
  'currency',
  'currency_type',
  'currency_amount',
  'card_type',
  'tran_date',
  'risk_level',
  'error',
];

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
const cut = (value: string, length: number): string => value.trim().slice(0, length);

/**
 * SSLCommerz API v4: cards, mobile banking and internet banking in Bangladesh. The shopper pays on
 * their page, so card data never reaches us.
 *
 * Their API takes the store password in the query string. Never log request URLs or put them in
 * error messages.
 */
@Injectable()
export class SslcommerzProvider implements PaymentProviderAdapter {
  readonly provider = 'SSLCOMMERZ';
  /** Checked here because their sandbox accepts amounts that the live system refuses. */
  readonly limits = { currency: 'BDT', min: '10', max: '500000' };

  constructor(
    private readonly config: AppConfigService,
    private readonly metrics: MetricsService,
  ) {}

  /** They have no call for this, so it looks up a payment that does not exist. */
  async accepts(account: MerchantAccount): Promise<boolean> {
    const res = await this.call(account, QUERY_PATH, {
      method: 'GET',
      params: { tran_id: randomUUID(), v: '1', format: 'json' },
    });
    // FAILED: wrong ID or password. INACTIVE: the store is switched off.
    return !['FAILED', 'INACTIVE'].includes(text(res.APIConnect));
  }

  async createPayment(account: MerchantAccount, r: PaymentRequest): Promise<string> {
    const res = await this.call(account, '/gwprocess/v4/api.php', {
      method: 'POST',
      params: {
        total_amount: roundMoney(r.amount, r.currency),
        currency: r.currency,
        tran_id: r.reference,
        success_url: r.returnUrl,
        fail_url: r.returnUrl,
        cancel_url: r.returnUrl,
        ipn_url: r.callbackUrl,
        emi_option: '0',
        cus_name: cut(r.customer.name, 50),
        cus_email: cut(r.customer.email, 50),
        cus_phone: cut(r.customer.phone, 20),
        cus_add1: cut(r.address.line1, 50),
        cus_city: cut(r.address.city, 50),
        cus_postcode: cut(r.address.postalCode ?? '', 30),
        cus_country: r.address.countryCode,
        // They ship nothing, so they do not get the delivery address.
        shipping_method: 'NO',
        num_of_item: String(r.itemCount),
        product_name: cut(r.description, 255),
        product_category: cut(r.category, 50),
        product_profile: 'general',
      },
    });
    const url = text(res.GatewayPageURL);
    if (res.status !== 'SUCCESS' || !/^https?:\/\//.test(url)) {
      throw new ProviderUnavailableError(
        `SSLCommerz refused the payment: ${cut(text(res.failedreason), 200) || 'no reason given'}`,
      );
    }
    return url;
  }

  async findPayment(account: MerchantAccount, reference: string): Promise<ProviderPayment> {
    const res = await this.query(account, { tran_id: reference });
    const attempts = Array.isArray(res.element) ? (res.element as Json[]) : [];
    const paid = attempts.find((a) => PAID.includes(text(a.status)) && text(a.val_id));
    if (paid) return this.validate(account, text(paid.val_id));
    // An unknown status keeps the attempt open: better to ask again than to give up on money.
    if (attempts.some((a) => !NOT_PAID.includes(text(a.status)))) return { state: 'OPEN' };
    const last = attempts.at(-1);
    return {
      state: 'NOT_PAID',
      reason: cut(text(last?.error) || text(last?.status) || 'Not found', 200),
    };
  }

  callbackReference(body: Json): string | null {
    return text(body.tran_id) || null;
  }

  /**
   * Signature: MD5 over the fields listed in `verify_key` plus the MD5 of the store password, sorted
   * by name. MD5 is their choice. It only keeps out noise, because `findPayment` decides.
   */
  readCallback(account: MerchantAccount, body: Json): ProviderCallback | null {
    const names = text(body.verify_key).split(',').filter(Boolean);
    // The signature must cover what we use.
    if (!names.includes('tran_id') || !names.includes('status')) return null;
    const signed = Object.fromEntries(
      names.filter((n) => typeof body[n] === 'string').map((n) => [n, body[n] as string]),
    );
    const md5 = (value: string) => createHash('md5').update(value).digest('hex');
    const fields: Record<string, string> = { ...signed, store_passwd: md5(account.secret) };
    const message = Object.keys(fields)
      .sort()
      .map((n) => `${n}=${fields[n]}`)
      .join('&');
    if (!safeEqual(md5(message), text(body.verify_sign))) return null;
    const payload = Object.fromEntries(
      Object.entries(signed).filter(([name]) => STORED_FIELDS.includes(name)),
    );
    return { reference: text(signed.tran_id), type: cut(text(signed.status), 40), payload };
  }

  async refund(
    account: MerchantAccount,
    r: { transactionId: string; amount: string; reason: string; reference: string },
  ): Promise<ProviderRefund> {
    const res = await this.query(account, {
      bank_tran_id: r.transactionId,
      refund_trans_id: r.reference,
      refe_id: r.reference,
      refund_amount: roundMoney(r.amount, 'BDT'),
      refund_remarks: cut(r.reason, 200),
    });
    const status = text(res.status).toLowerCase();
    if (status === 'failed') {
      return { state: 'FAILED', reason: cut(text(res.errorReason), 200) || 'No reason given' };
    }
    const refundId = text(res.refund_ref_id);
    // "success" means that they accepted the request. The money follows later.
    if (['success', 'processing'].includes(status) && refundId) {
      return { state: 'PENDING', refundId };
    }
    throw new ProviderUnavailableError('SSLCommerz gave an unexpected answer to a refund');
  }

  async findRefund(account: MerchantAccount, refundId: string): Promise<ProviderRefund> {
    const res = await this.query(account, { refund_ref_id: refundId });
    switch (text(res.status).toLowerCase()) {
      case 'refunded':
        return { state: 'SUCCEEDED' };
      case 'cancelled':
        return { state: 'FAILED', reason: cut(text(res.errorReason), 200) || 'Cancelled' };
      default:
        return { state: 'PENDING', refundId };
    }
  }

  private async validate(account: MerchantAccount, validationId: string): Promise<ProviderPayment> {
    const res = await this.call(account, '/validator/api/validationserverAPI.php', {
      method: 'GET',
      params: { val_id: validationId, v: '1', format: 'json' },
    });
    if (res.APIConnect !== 'DONE') {
      throw new ProviderUnavailableError('SSLCommerz could not validate the payment');
    }
    const status = text(res.status);
    if (!PAID.includes(status)) return { state: 'NOT_PAID', reason: cut(status, 200) };
    const transactionId = text(res.bank_tran_id);
    if (!transactionId) {
      throw new ProviderUnavailableError('SSLCommerz validated a payment without a transaction');
    }
    return {
      state: 'PAID',
      reference: text(res.tran_id),
      // What the shopper was asked for; `amount` is the same converted to BDT.
      amount: text(res.currency_amount),
      currency: text(res.currency_type),
      transactionId: cut(transactionId, 100),
      channel: cut(text(res.card_type), 100) || null,
      isRisky: text(res.risk_level) === '1',
    };
  }

  /** One endpoint looks up payments, starts refunds and looks up refunds. */
  private async query(account: MerchantAccount, params: Record<string, string>): Promise<Json> {
    const res = await this.call(account, QUERY_PATH, {
      method: 'GET',
      params: { ...params, v: '1', format: 'json' },
    });
    // Anything else means that they did not process the request, e.g. a wrong password.
    if (res.APIConnect !== 'DONE') {
      throw new ProviderUnavailableError(
        `SSLCommerz did not accept the request (${cut(text(res.APIConnect), 40) || 'no status'})`,
      );
    }
    return res;
  }

  private async call(
    account: MerchantAccount,
    path: string,
    { method, params }: { method: 'GET' | 'POST'; params: Record<string, string> },
  ): Promise<Json> {
    const base = account.isLive ? LIVE_URL : this.config.get('SSLCOMMERZ_SANDBOX_URL');
    const form = new URLSearchParams({
      ...params,
      store_id: account.merchantId,
      store_passwd: account.secret,
    });
    let status: number;
    try {
      const res = await this.metrics.providerRequest('sslcommerz', () =>
        fetch(method === 'GET' ? `${base}${path}?${form}` : `${base}${path}`, {
          method,
          body: method === 'POST' ? form : undefined,
          redirect: 'error',
          signal: AbortSignal.timeout(TIMEOUT_MS),
        }),
      );
      status = res.status;
      if (res.ok) {
        const json: unknown = await res.json();
        if (json && typeof json === 'object') return json as Json;
      }
    } catch {
      // The original error may hold the URL with the password.
      throw new ProviderUnavailableError('SSLCommerz did not answer');
    }
    throw new ProviderUnavailableError(`SSLCommerz gave an unusable answer (HTTP ${status})`);
  }
}
