import { type AddressDto, type PaymentProvider } from '@zylvexa/contracts';

/** An account at a provider: a business's own, or the platform's for subscriptions, with its password in the clear. Never log it. */
export interface MerchantAccount {
  provider: PaymentProvider;
  isLive: boolean;
  merchantId: string;
  secret: string;
}

export interface PaymentRequest {
  /** Our random name for the attempt. The provider reports it back. */
  reference: string;
  amount: string;
  currency: string;
  /** What is paid for, as shown on the payment page. */
  description: string;
  category: string;
  itemCount: number;
  customer: { name: string; email: string; phone: string };
  address: Pick<AddressDto, 'line1' | 'city' | 'postalCode' | 'countryCode'>;
  /** Where the shopper's browser goes afterwards, whatever the result. */
  returnUrl: string;
  /** Where the provider reports the result, server to server. */
  callbackUrl: string;
}

/** What the provider itself says about an attempt. */
export type ProviderPayment =
  | {
      state: 'PAID';
      reference: string;
      amount: string;
      currency: string;
      /** Refunds refer to this. */
      transactionId: string;
      channel: string | null;
      /** The provider advises to check the customer before shipping. */
      isRisky: boolean;
    }
  /** The shopper can still pay. */
  | { state: 'OPEN' }
  | { state: 'NOT_PAID'; reason: string };

export type ProviderRefund =
  | { state: 'PENDING'; refundId: string }
  | { state: 'SUCCEEDED' }
  | { state: 'FAILED'; reason: string };

export interface ProviderCallback {
  reference: string;
  /** The provider's word for what happened. A hint only: `findPayment` decides. */
  type: string;
  /** The message without its signature, safe to store. */
  payload: Record<string, string>;
}

/**
 * A payment provider. Adapters translate; they never touch orders, stock or the database. Results
 * always come from asking the provider, not from what a browser or a callback claims.
 */
export interface PaymentProviderAdapter {
  readonly provider: PaymentProvider;
  /** Amounts outside these limits are refused before the shopper leaves the store. */
  readonly limits: { currency: string; min: string; max: string };
  /** False when the provider says that this ID and password are wrong or switched off. */
  accepts(account: MerchantAccount): Promise<boolean>;
  /** Opens an attempt and returns the page on which the shopper pays. */
  createPayment(account: MerchantAccount, request: PaymentRequest): Promise<string>;
  findPayment(account: MerchantAccount, reference: string): Promise<ProviderPayment>;
  /** The reference in a callback, to find out whose account it belongs to. Not verified yet. */
  callbackReference(body: Record<string, unknown>): string | null;
  /** Null when the message was not signed with the account's password. */
  readCallback(account: MerchantAccount, body: Record<string, unknown>): ProviderCallback | null;
  refund(
    account: MerchantAccount,
    request: { transactionId: string; amount: string; reason: string; reference: string },
  ): Promise<ProviderRefund>;
  findRefund(account: MerchantAccount, refundId: string): Promise<ProviderRefund>;
}
