import { HttpStatus, Injectable } from '@nestjs/common';
import { type Customer } from '@prisma/client';
import { type CustomerDto, type CustomerSessionDto } from '@zylvexa/contracts';
import { type CustomerContext } from '../../common/context/customer-context';
import { AppException } from '../../common/errors/app.exception';
import { AppConfigService } from '../../config/app-config.service';
import { PrismaService } from '../../database/prisma.service';
import { MetricsService } from '../../infrastructure/metrics/metrics.service';
import { OutboxService } from '../../infrastructure/outbox/outbox.service';
import { AuditService } from '../audit-logs/audit.service';
import { PasswordService } from '../auth/password.service';
import { CustomerPasswordResetsService } from './customer-password-resets.service';
import { CustomerSessionsService } from './customer-sessions.service';
import { toCustomerDto } from './customer.mapper';
import {
  type ChangeCustomerPasswordDto,
  type LoginCustomerDto,
  type RegisterCustomerDto,
  type ResetCustomerPasswordDto,
  type UpdateCustomerProfileDto,
} from './dto/customer.dto';

/** What customers do with their own account at one store. */
@Injectable()
export class CustomerAccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly sessions: CustomerSessionsService,
    private readonly passwordResets: CustomerPasswordResetsService,
    private readonly outbox: OutboxService,
    private readonly config: AppConfigService,
    private readonly metrics: MetricsService,
    private readonly audit: AuditService,
  ) {}

  async register(tenantId: string, dto: RegisterCustomerDto): Promise<CustomerSessionDto> {
    const where = { tenantId_email: { tenantId, email: dto.email } };
    if (await this.prisma.customer.findUnique({ where })) {
      throw AppException.conflict('An account with this email already exists');
    }
    const passwordHash = await this.passwords.hash(dto.password);
    const customer = await this.prisma.transaction(async (tx) => {
      const created = await tx.customer.create({
        data: { tenantId, email: dto.email, name: dto.name, phone: dto.phone, passwordHash },
      });
      await this.audit.record(
        {
          action: 'customer.registered',
          entityType: 'customer',
          entityId: created.id,
          tenantId,
        },
        tx,
      );
      return created;
    });
    return this.startSession(customer);
  }

  async login(tenantId: string, dto: LoginCustomerDto): Promise<CustomerSessionDto> {
    const invalid = () => {
      this.metrics.authFailures.inc();
      return new AppException(
        'INVALID_CREDENTIALS',
        'Invalid email or password',
        HttpStatus.UNAUTHORIZED,
      );
    };
    const customer = await this.prisma.customer.findUnique({
      where: { tenantId_email: { tenantId, email: dto.email } },
    });
    if (!customer) {
      await this.passwords.verifyDummy(dto.password);
      throw invalid();
    }
    if (customer.lockedUntil && customer.lockedUntil > new Date()) {
      throw new AppException(
        'ACCOUNT_LOCKED',
        'Too many failed attempts. Try again later or reset your password.',
        HttpStatus.LOCKED,
      );
    }
    if (!(await this.passwords.verify(customer.passwordHash, dto.password))) {
      await this.countFailure(customer.id);
      throw invalid();
    }
    if (customer.status !== 'ACTIVE') throw AppException.forbidden('This account is disabled');

    const passwordHash = this.passwords.needsRehash(customer.passwordHash)
      ? await this.passwords.hash(dto.password)
      : undefined;
    const updated = await this.prisma.customer.update({
      where: { id: customer.id },
      data: { failedLoginCount: 0, lockedUntil: null, passwordHash },
    });
    return this.startSession(updated);
  }

  /** Answers the same whether or not the account exists. The link leads to the store of `host`. */
  async forgotPassword(tenantId: string, host: string, email: string): Promise<void> {
    const customer = await this.prisma.customer.findUnique({
      where: { tenantId_email: { tenantId, email } },
    });
    if (customer?.status !== 'ACTIVE') return;
    const { id } = customer;
    await this.prisma.transaction(async (tx) => {
      const payload = { customerId: id, storeHost: host };
      await this.outbox.publish(tx, 'customer.password_reset_requested', payload, tenantId);
      await this.audit.record(
        {
          action: 'customer.password_reset_requested',
          entityType: 'customer',
          entityId: id,
          tenantId,
        },
        tx,
      );
    });
  }

  /** Signs out every device, because someone else may have known the old password. */
  async resetPassword(tenantId: string, dto: ResetCustomerPasswordDto): Promise<void> {
    const passwordHash = await this.passwords.hash(dto.password);
    await this.prisma.transaction(async (tx) => {
      const id = await this.passwordResets.consume(tx, tenantId, dto.token);
      await tx.customer.update({
        where: { id },
        data: { passwordHash, failedLoginCount: 0, lockedUntil: null },
      });
      await this.sessions.revokeAll(tx, tenantId, id);
      await this.audit.record(
        { action: 'customer.password_reset', entityType: 'customer', entityId: id, tenantId },
        tx,
      );
    });
  }

  logout(customer: CustomerContext): Promise<void> {
    return this.sessions.revoke(customer);
  }

  async profile(customer: CustomerContext): Promise<CustomerDto> {
    return toCustomerDto(await this.find(customer));
  }

  async updateProfile(
    customer: CustomerContext,
    dto: UpdateCustomerProfileDto,
  ): Promise<CustomerDto> {
    const { id } = await this.find(customer);
    return toCustomerDto(
      await this.prisma.customer.update({
        where: { id },
        data: { name: dto.name, phone: dto.phone },
      }),
    );
  }

  /** Signs out every other device. */
  async changePassword(customer: CustomerContext, dto: ChangeCustomerPasswordDto): Promise<void> {
    const { id, passwordHash: current } = await this.find(customer);
    if (!(await this.passwords.verify(current, dto.currentPassword))) {
      throw new AppException(
        'INVALID_CREDENTIALS',
        'Current password is incorrect',
        HttpStatus.BAD_REQUEST,
      );
    }
    const passwordHash = await this.passwords.hash(dto.newPassword);
    await this.prisma.transaction(async (tx) => {
      await tx.customer.update({ where: { id }, data: { passwordHash } });
      await this.sessions.revokeAll(tx, customer.tenantId, id, customer.sessionId);
      await this.passwordResets.revoke(tx, customer.tenantId, id);
      await this.audit.record(
        { action: 'customer.password_changed', entityType: 'customer', entityId: id },
        tx,
      );
    });
  }

  private find({ tenantId, customerId }: CustomerContext): Promise<Customer> {
    return this.prisma.customer.findFirstOrThrow({ where: { id: customerId, tenantId } });
  }

  private async countFailure(id: string): Promise<void> {
    const { failedLoginCount } = await this.prisma.customer.update({
      where: { id },
      data: { failedLoginCount: { increment: 1 } },
      select: { failedLoginCount: true },
    });
    if (failedLoginCount < this.config.get('AUTH_MAX_FAILED_LOGINS')) return;
    const lockedUntil = new Date(Date.now() + this.config.get('AUTH_LOCKOUT_MINUTES') * 60_000);
    await this.prisma.customer.update({
      where: { id },
      data: { failedLoginCount: 0, lockedUntil },
    });
  }

  private async startSession(customer: Customer): Promise<CustomerSessionDto> {
    const { token, expiresAt } = await this.sessions.create(customer.tenantId, customer.id);
    return { customer: toCustomerDto(customer), token, expiresAt: expiresAt.toISOString() };
  }
}
