import { Injectable } from '@nestjs/common';
import { type CourierAccountDto } from '@zylvexa/contracts';
import { type TenantContext } from '../../common/context/tenant-context';
import { AppException } from '../../common/errors/app.exception';
import { notSaved, ProviderUnavailableError } from '../../common/errors/provider-unavailable.error';
import { SecretsService } from '../../config/secrets.service';
import { PrismaService, type Tx } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { type CourierKeys } from './couriers/courier';
import { SteadfastCourier } from './couriers/steadfast.courier';
import { type UpdateCourierAccountDto } from './dto/shipment.dto';

const COURIER = 'STEADFAST';

/** The account of each business at a courier. Keys are encrypted and never returned. */
@Injectable()
export class CourierAccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly secrets: SecretsService,
    private readonly audit: AuditService,
    private readonly steadfast: SteadfastCourier,
  ) {}

  async get({ tenantId }: TenantContext): Promise<CourierAccountDto> {
    const [account, tenant] = await Promise.all([
      this.find(tenantId),
      this.prisma.tenant.findUniqueOrThrow({
        where: { id: tenantId },
        select: { currency: true },
      }),
    ]);
    const { name, currency } = this.steadfast;
    return {
      courier: COURIER,
      isEnabled: account?.isEnabled ?? false,
      hasKeys: !!account,
      unavailable:
        this.secrets.unavailable ??
        (tenant.currency === currency
          ? null
          : `${name} collects ${currency} only, and your business uses ${tenant.currency}`),
    };
  }

  async update(ctx: TenantContext, dto: UpdateCourierAccountDto): Promise<CourierAccountDto> {
    const { tenantId } = ctx;
    const { isEnabled, apiKey, secretKey } = dto;
    if (this.secrets.unavailable) throw AppException.badRequest(this.secrets.unavailable);
    if (!apiKey !== !secretKey) throw AppException.badRequest('Enter both keys');
    const keys = apiKey && secretKey ? ({ apiKey, secretKey } satisfies CourierKeys) : null;
    const current = await this.find(tenantId);
    if (!keys && !current) throw AppException.badRequest('Enter both keys');
    const data = {
      isEnabled,
      secretEncrypted: keys
        ? this.secrets.encrypt(JSON.stringify(keys), this.context(tenantId))
        : current!.secretEncrypted,
    };
    if (isEnabled && (keys || !current!.isEnabled)) {
      await this.check(keys ?? (await this.keys(tenantId).catch(notSaved)));
    }
    await this.prisma.transaction(async (tx) => {
      await tx.courierAccount.upsert({
        where: { tenantId_courier: { tenantId, courier: COURIER } },
        create: { ...data, tenantId, courier: COURIER },
        update: data,
      });
      await this.audit.record(
        {
          action: 'courier_account.updated',
          entityType: 'courier_account',
          entityId: tenantId,
          tenantId,
          metadata: { courier: COURIER, isEnabled, keysChanged: !!keys },
        },
        tx,
      );
    });
    return this.get(ctx);
  }

  /** Which couriers can be booked from an order. */
  async available(ctx: TenantContext): Promise<{ steadfast: boolean }> {
    const { isEnabled, unavailable } = await this.get(ctx);
    return { steadfast: isEnabled && !unavailable };
  }

  /** Keys for a new parcel. */
  async forNewShipment(ctx: TenantContext): Promise<CourierKeys> {
    if (!(await this.available(ctx)).steadfast) {
      throw AppException.conflict('Turn on Steadfast in the settings first');
    }
    return this.keys(ctx.tenantId).catch((err: unknown) => {
      throw err instanceof ProviderUnavailableError ? AppException.conflict(err.message) : err;
    });
  }

  /** Keys for a parcel that exists already, also when the store has stopped using the courier. */
  async keys(tenantId: string): Promise<CourierKeys> {
    const account = await this.find(tenantId);
    if (!account) throw new ProviderUnavailableError('The courier account was removed');
    return JSON.parse(
      this.secrets.decrypt(account.secretEncrypted, this.context(tenantId)),
    ) as CourierKeys;
  }

  /** Without this, the first parcel would show that the keys are wrong. */
  private async check(keys: CourierKeys): Promise<void> {
    if (await this.steadfast.accepts(keys).catch(notSaved)) return;
    throw AppException.badRequest('Steadfast does not accept these keys');
  }

  private find(tenantId: string, client: Tx | PrismaService = this.prisma) {
    return client.courierAccount.findUnique({
      where: { tenantId_courier: { tenantId, courier: COURIER } },
    });
  }

  private context(tenantId: string): string {
    return `courier_account:${tenantId}:${COURIER}`;
  }
}
