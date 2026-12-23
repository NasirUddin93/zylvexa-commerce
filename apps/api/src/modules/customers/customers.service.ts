import { Injectable } from '@nestjs/common';
import { type Customer, type Prisma } from '@prisma/client';
import { type CustomerDto } from '@zylvexa/contracts';
import { type TenantContext } from '../../common/context/tenant-context';
import { AppException } from '../../common/errors/app.exception';
import { Paginated } from '../../common/http/paginated';
import { PrismaService, type Tx } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { CustomerSessionsService } from './customer-sessions.service';
import { toCustomerDto } from './customer.mapper';
import { type ListCustomersDto, type UpdateCustomerDto } from './dto/customer.dto';

/** Staff view of customers. They belong to the whole tenant, not to a branch. */
@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: CustomerSessionsService,
    private readonly audit: AuditService,
  ) {}

  async list(ctx: TenantContext, q: ListCustomersDto): Promise<Paginated<CustomerDto>> {
    const { page, pageSize, skip, take } = q.pagination;
    const sort = q.sortOrder ?? 'desc';
    const contains = q.search ? { contains: q.search, mode: 'insensitive' as const } : undefined;
    const where: Prisma.CustomerWhereInput = {
      tenantId: ctx.tenantId,
      status: q.status,
      ...(contains ? { OR: [{ name: contains }, { email: contains }, { phone: contains }] } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.customer.findMany({
        where,
        orderBy: [{ createdAt: sort }, { id: sort }],
        skip,
        take,
      }),
      this.prisma.customer.count({ where }),
    ]);
    return new Paginated(rows.map(toCustomerDto), page, pageSize, total);
  }

  async get(ctx: TenantContext, id: string): Promise<CustomerDto> {
    return toCustomerDto(await this.find(ctx, id));
  }

  async update(ctx: TenantContext, id: string, dto: UpdateCustomerDto): Promise<CustomerDto> {
    return this.prisma.transaction(async (tx) => {
      const { status: from } = await this.find(ctx, id, tx);
      const customer = await tx.customer.update({ where: { id }, data: { status: dto.status } });
      if (dto.status === 'DISABLED') await this.sessions.revokeAll(tx, ctx.tenantId, id);
      await this.audit.record(
        {
          action: 'customer.status_changed',
          entityType: 'customer',
          entityId: id,
          metadata: { from, to: dto.status },
        },
        tx,
      );
      return toCustomerDto(customer);
    });
  }

  private async find(
    ctx: TenantContext,
    id: string,
    client: Tx | PrismaService = this.prisma,
  ): Promise<Customer> {
    const customer = await client.customer.findFirst({ where: { id, tenantId: ctx.tenantId } });
    if (!customer) throw AppException.notFound('Customer');
    return customer;
  }
}
