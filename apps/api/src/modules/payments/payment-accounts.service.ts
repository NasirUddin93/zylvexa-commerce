import { HttpStatus, Injectable } from '@nestjs/common';
import { type Payment, type PaymentAccount } from '@prisma/client';
import { type PaymentAccountDto, type StorefrontTenantDto } from '@zylvexa/contracts';
import { compareDecimal } from '@zylvexa/shared-utils';
import { type TenantContext } from '../../common/context/tenant-context';
import { AppException } from '../../common/errors/app.exception';
import { notSaved, ProviderUnavailableError } from '../../common/errors/provider-unavailable.error';
import { SecretsService } from '../../config/secrets.service';
import { PrismaService, type Tx } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { type UpdatePaymentAccountDto } from './dto/payment.dto';
import { type MerchantAccount } from './providers/payment-provider';
import { SslcommerzProvider } from './providers/sslcommerz.provider';

const PROVIDER = 'SSLCOMMERZ';

type StoredAccount = Pick<
  PaymentAccount,
  'tenantId' | 'provider' | 'isLive' | 'merchantId' | 'secretEncrypted'
>;

/** Shoppers see this. It does not say why, because that is the store's business. */
export const paymentUnavailable = (
  message = 'This store cannot take online payments at the moment',
) => new AppException('PAYMENT_UNAVAILABLE', message, HttpStatus.CONFLICT);

/**
 * The merchant account of each business. Customers pay the business directly; the money never
 * passes through the platform. Passwords are encrypted and no response ever contains them.
 */
@Injectable()
export class PaymentAccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly secrets: SecretsService,
    private readonly audit: AuditService,
    private readonly sslcommerz: SslcommerzProvider,
  ) {}

  async get(ctx: TenantContext): Promise<PaymentAccountDto> {
    const [account, tenant] = await Promise.all([
      this.find(ctx.tenantId),
      this.prisma.tenant.findUniqueOrThrow({
        where: { id: ctx.tenantId },
        select: { currency: true },
      }),
    ]);
    return this.toDto(account, tenant.currency);
  }

  async update(ctx: TenantContext, dto: UpdatePaymentAccountDto): Promise<PaymentAccountDto> {
    const { tenantId } = ctx;
    const { secret, ...data } = dto;
    if (this.secrets.unavailable) throw AppException.badRequest(this.secrets.unavailable);
    const current = await this.find(tenantId);
    // The old password belongs to the old account.
    const sameAccount = current?.merchantId === data.merchantId && current.isLive === data.isLive;
    if (!secret && !sameAccount) {
      throw AppException.badRequest('Enter the store password of this account');
    }
    const secretEncrypted = secret
      ? this.secrets.encrypt(secret, this.context(tenantId))
      : current!.secretEncrypted;
    const saved = { ...data, secretEncrypted };
    if (data.isEnabled && (secret || !current!.isEnabled)) {
      await this.check({ ...saved, tenantId, provider: PROVIDER });
    }
    await this.prisma.transaction(async (tx) => {
      await tx.paymentAccount.upsert({
        where: { tenantId_provider: { tenantId, provider: PROVIDER } },
        create: { ...saved, tenantId, provider: PROVIDER },
        update: saved,
      });
      await this.audit.record(
        {
          action: 'payment_account.updated',
          entityType: 'payment_account',
          entityId: tenantId,
          tenantId,
          metadata: { ...data, provider: PROVIDER, secretChanged: !!secret },
        },
        tx,
      );
    });
    return this.get(ctx);
  }

  /** What shoppers may know. Null: the store does not take online payments. */
  async publicInfo(
    tenantId: string,
    currency: string,
  ): Promise<StorefrontTenantDto['onlinePayment']> {
    const account = await this.find(tenantId);
    return account?.isEnabled && !this.unavailable(currency) ? { isTest: !account.isLive } : null;
  }

  /** Refuses an order that could not be paid online. */
  async assertPayable(tx: Tx, tenantId: string, total: string, currency: string): Promise<void> {
    const account = await this.find(tenantId, tx);
    if (!account?.isEnabled || this.unavailable(currency)) throw paymentUnavailable();
    const { min, max } = this.sslcommerz.limits;
    if (compareDecimal(total, min) < 0 || compareDecimal(total, max) > 0) {
      throw paymentUnavailable(
        `Only orders from ${min} to ${max} ${currency} can be paid online. Choose cash on delivery`,
      );
    }
  }

  /** The account on which new payments are made. */
  async forNewPayment(tenantId: string): Promise<MerchantAccount> {
    const account = await this.find(tenantId);
    if (!account?.isEnabled) throw paymentUnavailable();
    return this.open(account);
  }

  /**
   * The account that an earlier payment was made on, also when the store has stopped taking online
   * payments. Another account knows nothing about the payment, and its answers would be wrong.
   */
  async forPayment(
    p: Pick<Payment, 'tenantId' | 'merchantId' | 'isLive'>,
  ): Promise<MerchantAccount> {
    const account = await this.find(p.tenantId);
    if (!account || account.merchantId !== p.merchantId || account.isLive !== p.isLive) {
      throw new ProviderUnavailableError(
        'This payment was made on another merchant account than the one in the settings',
      );
    }
    return this.open(account);
  }

  /** Without this, the first customer who wants to pay would find out that the account is wrong. */
  private async check(account: StoredAccount): Promise<void> {
    let accepted: boolean;
    try {
      accepted = await this.sslcommerz.accepts(this.open(account));
    } catch (err) {
      notSaved(err);
    }
    if (accepted) return;
    throw AppException.badRequest(
      `SSLCommerz does not accept this store ID and password in ${account.isLive ? 'live' : 'test'} mode`,
    );
  }

  private find(tenantId: string, client: Tx | PrismaService = this.prisma) {
    return client.paymentAccount.findUnique({
      where: { tenantId_provider: { tenantId, provider: PROVIDER } },
    });
  }

  private open(a: StoredAccount): MerchantAccount {
    const { tenantId, provider, isLive, merchantId } = a;
    const secret = this.secrets.decrypt(a.secretEncrypted, this.context(tenantId));
    return { provider, isLive, merchantId, secret };
  }

  private context(tenantId: string): string {
    return `payment_account:${tenantId}:${PROVIDER}`;
  }

  private unavailable(currency: string): string | null {
    if (this.secrets.unavailable) return this.secrets.unavailable;
    const { currency: supported } = this.sslcommerz.limits;
    return currency === supported
      ? null
      : `SSLCommerz takes ${supported} only, and your business uses ${currency}`;
  }

  private toDto(a: PaymentAccount | null, currency: string): PaymentAccountDto {
    return {
      provider: PROVIDER,
      isEnabled: a?.isEnabled ?? false,
      isLive: a?.isLive ?? false,
      merchantId: a?.merchantId ?? '',
      hasSecret: !!a,
      unavailable: this.unavailable(currency),
    };
  }
}
