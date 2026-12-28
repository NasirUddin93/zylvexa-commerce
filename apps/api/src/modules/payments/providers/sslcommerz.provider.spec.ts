import { randomBytes } from 'node:crypto';
import { decryptSecret, encryptSecret } from '../../../common/utils/crypto';
import { type MetricsService } from '../../../infrastructure/metrics/metrics.service';
import { type AppConfigService } from '../../../config/app-config.service';
import { type MerchantAccount } from './payment-provider';
import { SslcommerzProvider } from './sslcommerz.provider';

/** The example message and public test password from SSLCommerz's own Python library. */
const ACCOUNT: MerchantAccount = {
  provider: 'SSLCOMMERZ',
  isLive: false,
  merchantId: 'test_testemi',
  secret: 'test_testemi@ssl',
};
const MESSAGE = {
  tran_id: '5E121A0D01F92',
  val_id: '200105225826116qFnATY9sHIwo',
  amount: '10.00',
  card_type: 'VISA-Dutch Bangla',
  store_amount: '9.75',
  card_no: '418117XXXXXX6675',
  bank_tran_id: '200105225825DBgSoRGLvczhFjj',
  status: 'VALID',
  tran_date: '2020-01-05 22:58:21',
  currency: 'BDT',
  card_issuer: 'TRUST BANK, LTD.',
  card_brand: 'VISA',
  card_issuer_country: 'Bangladesh',
  card_issuer_country_code: 'BD',
  store_id: 'test_testemi',
  currency_type: 'BDT',
  currency_amount: '10.00',
  currency_rate: '1.0000',
  base_fair: '0.00',
  value_a: '',
  value_b: '',
  value_c: '',
  value_d: '',
  risk_level: '0',
  risk_title: 'Safe',
  verify_sign: 'd42fab70ae0bcbda5280e7baffef60b0',
  verify_key:
    'amount,bank_tran_id,base_fair,card_brand,card_issuer,card_issuer_country,card_issuer_country_code,card_no,card_type,currency,currency_amount,currency_rate,currency_type,risk_level,risk_title,status,store_amount,store_id,tran_date,tran_id,val_id,value_a,value_b,value_c,value_d',
};

describe('SslcommerzProvider callbacks', () => {
  const provider = new SslcommerzProvider({} as AppConfigService, {} as MetricsService);

  it('accepts a message signed by SSLCommerz, and keeps neither password nor card number', () => {
    const callback = provider.readCallback(ACCOUNT, MESSAGE);
    expect(callback).toMatchObject({ reference: '5E121A0D01F92', type: 'VALID' });
    expect(callback?.payload).not.toHaveProperty('store_passwd');
    expect(callback?.payload).not.toHaveProperty('card_no');
  });

  it.each([
    ['a changed amount', { ...MESSAGE, amount: '1.00' }],
    ['a changed order', { ...MESSAGE, tran_id: 'another' }],
    ['no signature', { ...MESSAGE, verify_sign: undefined }],
    ['a signature that does not cover the status', { ...MESSAGE, verify_key: 'tran_id,amount' }],
  ])('refuses %s', (_, body) => {
    expect(provider.readCallback(ACCOUNT, body)).toBeNull();
  });

  it('refuses a message signed for another account', () => {
    expect(provider.readCallback({ ...ACCOUNT, secret: 'other' }, MESSAGE)).toBeNull();
  });
});

describe('encryptSecret', () => {
  const key = randomBytes(32);

  it('gives the secret back only for the same key and owner', () => {
    const stored = encryptSecret('pässword', key, 'tenant-1');
    expect(stored).not.toContain('pässword');
    expect(decryptSecret(stored, key, 'tenant-1')).toBe('pässword');
    expect(() => decryptSecret(stored, key, 'tenant-2')).toThrow();
    expect(() => decryptSecret(stored, randomBytes(32), 'tenant-1')).toThrow();
  });
});
