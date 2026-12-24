import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma, type Tenant } from '@prisma/client';
import { slugify } from '@zylvexa/shared-utils';
import { resolveTxt } from 'node:dns/promises';
import { type AuthUser, type TenantContext } from '../../common/context/tenant-context';
import { AppException } from '../../common/errors/app.exception';
import { randomToken } from '../../common/utils/crypto';
import { PrismaService } from '../../database/prisma.service';
import { CacheService } from '../../infrastructure/cache/cache.service';
import { AuditService } from '../audit-logs/audit.service';
import { RolesService } from '../roles/roles.service';
import {
  type AddDomainDto,
  type CreateTenantDto,
  TENANT_SLUG_RE,
  type UpdateTenantDto,
} from './dto/tenant.dto';
import { EntitlementsService } from '../subscriptions/entitlements.service';

/** Slugs that would collide with platform subdomains. */
const RESERVED_SLUGS = new Set([
  'www',
  'api',
  'admin',
  'app',
  'dashboard',
  'mail',
  'smtp',
  'static',
  'cdn',
  'assets',
  'status',
  'help',
  'support',
  'docs',
  'blog',
  'billing',
  'auth',
  'login',
  'zylvexa',
]);

const SETTING_KEY_RE = /^[a-z0-9_.-]{1,100}$/;

export function toTenantDto(t: Tenant) {
  return {
    id: t.id,
    name: t.name,
    slug: t.slug,
    status: t.status,
    currency: t.currency,
    timezone: t.timezone,
    createdAt: t.createdAt.toISOString(),
  };
}

@Injectable()
export class TenantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly roles: RolesService,
    private readonly audit: AuditService,
    private readonly cache: CacheService,
    private readonly entitlements: EntitlementsService,
  ) {}

  /**
   * Provisions a business: tenant, trial subscription, system roles, owner membership, a default branch and warehouse,
   * all in one transaction.
   */
  async create(user: AuthUser, dto: CreateTenantDto) {
    const slug = dto.slug ?? slugify(dto.name, 63).replace(/^-+|-+$/g, '');
    if (!TENANT_SLUG_RE.test(slug) || RESERVED_SLUGS.has(slug)) {
      throw AppException.badRequest('This business URL is not available', [{ field: 'slug' }]);
    }
    if (await this.prisma.tenant.findUnique({ where: { slug } })) {
      throw AppException.conflict('This business URL is already taken', [{ field: 'slug' }]);
    }

    return this.prisma.transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: {
          name: dto.name,
          slug,
          currency: dto.currency ?? 'BDT',
          timezone: dto.timezone ?? 'Asia/Dhaka',
        },
      });
      await this.entitlements.startTrial(tx, tenant.id);
      const roleIds = await this.roles.createSystemRoles(tx, tenant.id);
      const branch = await tx.branch.create({
        data: { tenantId: tenant.id, name: 'Main Branch', code: 'MAIN' },
      });
      await tx.warehouse.create({
        data: { tenantId: tenant.id, branchId: branch.id, name: 'Main Warehouse', code: 'MAIN-WH' },
      });
      await tx.tenantMembership.create({
        data: {
          tenantId: tenant.id,
          userId: user.userId,
          // tenant_id is inherited from the membership through the composite foreign key.
          roles: { create: { roleId: roleIds.get('Owner')! } },
        },
      });
      await this.audit.record(
        {
          action: 'tenant.created',
          entityType: 'tenant',
          entityId: tenant.id,
          tenantId: tenant.id,
          metadata: { name: tenant.name, slug },
        },
        tx,
      );
      return toTenantDto(tenant);
    });
  }

  async listForUser(user: AuthUser) {
    const memberships = await this.prisma.tenantMembership.findMany({
      where: { userId: user.userId, status: 'ACTIVE', tenant: { status: 'ACTIVE' } },
      include: { tenant: true, roles: { include: { role: { select: { name: true } } } } },
      orderBy: { createdAt: 'asc' },
    });
    return memberships.map((m) => ({
      ...toTenantDto(m.tenant),
      role: m.roles.map((r) => r.role.name),
    }));
  }

  async get(tenantId: string) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant) throw AppException.notFound('Business');
    return toTenantDto(tenant);
  }

  async update(ctx: TenantContext, dto: UpdateTenantDto) {
    return this.prisma.transaction(async (tx) => {
      const tenant = await tx.tenant.update({
        where: { id: ctx.tenantId },
        data: { name: dto.name, timezone: dto.timezone },
      });
      await this.audit.record(
        {
          action: 'tenant.updated',
          entityType: 'tenant',
          entityId: ctx.tenantId,
          metadata: { ...dto },
        },
        tx,
      );
      await this.cache.invalidateNamespace(ctx.tenantId, 'storefront');
      return toTenantDto(tenant);
    });
  }

  async getSettings(ctx: TenantContext): Promise<Record<string, unknown>> {
    const rows = await this.prisma.tenantSetting.findMany({ where: { tenantId: ctx.tenantId } });
    return Object.fromEntries(rows.map((r) => [r.key, r.value]));
  }

  async upsertSetting(ctx: TenantContext, key: string, value: unknown) {
    if (!SETTING_KEY_RE.test(key)) throw AppException.badRequest('Invalid setting key');
    if (value === undefined || JSON.stringify(value).length > 16_384) {
      throw AppException.badRequest('Setting value is missing or too large');
    }
    await this.prisma.transaction(async (tx) => {
      await tx.tenantSetting.upsert({
        where: { tenantId_key: { tenantId: ctx.tenantId, key } },
        create: { tenantId: ctx.tenantId, key, value: value as Prisma.InputJsonValue },
        update: { value: value as Prisma.InputJsonValue },
      });
      await this.audit.record(
        { action: 'tenant.setting_updated', entityType: 'tenant_setting', entityId: key },
        tx,
      );
    });
    return { key, value };
  }

  listDomains(ctx: TenantContext) {
    return this.prisma.tenantDomain.findMany({
      where: { tenantId: ctx.tenantId },
      orderBy: { createdAt: 'asc' },
    });
  }

  async addDomain(ctx: TenantContext, dto: AddDomainDto) {
    const domain = await this.prisma.transaction(async (tx) => {
      await this.entitlements.assertRoom(tx, ctx.tenantId, 'domains');
      const created = await tx.tenantDomain.create({
        data: { tenantId: ctx.tenantId, domain: dto.domain, verificationToken: randomToken(24) },
      });
      await this.audit.record(
        {
          action: 'tenant.domain_added',
          entityType: 'tenant_domain',
          entityId: created.id,
          metadata: { domain: dto.domain },
        },
        tx,
      );
      return created;
    });
    return {
      ...domain,
      instructions: `Create a DNS TXT record "_zylvexa.${domain.domain}" with value "zylvexa-verify=${domain.verificationToken}", then call verify.`,
    };
  }

  /** The store keeps its address at the platform. The domain stops working within a minute. */
  async removeDomain(ctx: TenantContext, id: string): Promise<void> {
    const domain = await this.prisma.tenantDomain.findFirst({
      where: { id, tenantId: ctx.tenantId },
    });
    if (!domain) throw AppException.notFound('Domain');
    await this.prisma.transaction(async (tx) => {
      await tx.tenantDomain.delete({ where: { id } });
      await this.audit.record(
        {
          action: 'tenant.domain_removed',
          entityType: 'tenant_domain',
          entityId: id,
          metadata: { domain: domain.domain },
        },
        tx,
      );
    });
  }

  /** Verifies domain ownership via DNS TXT record; unverified domains never resolve a storefront. */
  async verifyDomain(ctx: TenantContext, domainId: string) {
    const domain = await this.prisma.tenantDomain.findFirst({
      where: { id: domainId, tenantId: ctx.tenantId },
    });
    if (!domain) throw AppException.notFound('Domain');
    if (domain.verifiedAt) return domain;
    let records: string[][] = [];
    try {
      records = await resolveTxt(`_zylvexa.${domain.domain}`);
    } catch {
      records = [];
    }
    const expected = `zylvexa-verify=${domain.verificationToken}`;
    if (!records.some((chunks) => chunks.join('') === expected)) {
      throw new AppException(
        'BAD_REQUEST',
        'Verification TXT record not found yet',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    // Only one business can have a verified domain, which a unique index in the database ensures.
    const verified = await this.prisma.tenantDomain
      .update({ where: { id: domain.id }, data: { verifiedAt: new Date() } })
      .catch((err: unknown) => {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
          throw AppException.conflict('Another business uses this domain. Remove it there first');
        }
        throw err;
      });
    await this.audit.record({
      action: 'tenant.domain_verified',
      entityType: 'tenant_domain',
      entityId: domain.id,
    });
    return verified;
  }
}
