import { Injectable } from '@nestjs/common';
import { type Order, type Prisma } from '@prisma/client';
import {
  type CustomerOrderDto,
  type OrderDto,
  type OrderStatus,
  type OrderTrackingDto,
} from '@zylvexa/contracts';
import { type CustomerContext } from '../../common/context/customer-context';
import { type TenantContext } from '../../common/context/tenant-context';
import { type PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { AppException } from '../../common/errors/app.exception';
import { Paginated } from '../../common/http/paginated';
import { PrismaService, type Tx } from '../../database/prisma.service';
import { InventoryAccessService } from '../inventory/inventory-access.service';
import { OnlineStoreService } from '../storefront/online-store.service';
import {
  type CancelOrderDto,
  type ChangeOrderStatusDto,
  type ListOrdersDto,
  type RecordOrderPaymentDto,
  type TrackOrderDto,
} from './dto/order.dto';
import { canCustomerCancel } from './order-state';
import { OrderWorkflowService } from './order-workflow.service';
import {
  customerOrderInclude,
  orderInclude,
  toCustomerOrderDto,
  toOrderDto,
  toTrackingDto,
} from './order.mapper';
import { samePhone } from './phone';

/** Also after a return: couriers hand over the cash later. */
const DELIVERED_STATUSES: readonly OrderStatus[] = ['DELIVERED', 'PARTIALLY_RETURNED', 'RETURNED'];

/**
 * Orders after checkout. Every change locks the order row first, so status, stock and payment
 * always agree. Staff see the orders of warehouses in their branches; customers see their own.
 */
@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: InventoryAccessService,
    private readonly workflow: OrderWorkflowService,
    private readonly stores: OnlineStoreService,
  ) {}

  // ───────────── Staff ─────────────

  async list(ctx: TenantContext, q: ListOrdersDto): Promise<Paginated<OrderDto>> {
    const { page, pageSize, skip, take } = q.pagination;
    const sort = q.sortOrder ?? 'desc';
    const contains = q.search ? { contains: q.search, mode: 'insensitive' as const } : undefined;
    const where: Prisma.OrderWhereInput = {
      tenantId: ctx.tenantId,
      status: q.status,
      paymentStatus: q.paymentStatus,
      customerId: q.customerId,
      warehouseId: await this.access.warehouseFilter(ctx, q.warehouseId),
      ...(contains
        ? {
            OR: [
              { number: contains },
              { customer: { name: contains } },
              { address: { phone: contains } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where,
        include: orderInclude,
        orderBy: [{ createdAt: sort }, { id: sort }],
        skip,
        take,
      }),
      this.prisma.order.count({ where }),
    ]);
    return new Paginated(rows.map(toOrderDto), page, pageSize, total);
  }

  async get(ctx: TenantContext, id: string): Promise<OrderDto> {
    const order = await this.prisma.order.findFirst({
      where: { id, tenantId: ctx.tenantId },
      include: orderInclude,
    });
    if (!order) throw AppException.notFound('Order');
    await this.access.warehouse(ctx, order.warehouseId);
    return toOrderDto(order);
  }

  changeStatus(ctx: TenantContext, id: string, dto: ChangeOrderStatusDto): Promise<OrderDto> {
    return this.staffChange(ctx, id, (tx, order) =>
      this.workflow.transition(tx, order, dto.status, { staffId: ctx.userId }, dto.note),
    );
  }

  cancel(ctx: TenantContext, id: string, dto: CancelOrderDto): Promise<OrderDto> {
    return this.staffChange(ctx, id, (tx, order) =>
      this.workflow.transition(tx, order, 'CANCELLED', { staffId: ctx.userId }, dto.reason),
    );
  }

  /** Records that the whole amount was collected. It is due on delivery, so not before. */
  recordPayment(ctx: TenantContext, id: string, dto: RecordOrderPaymentDto): Promise<OrderDto> {
    return this.staffChange(ctx, id, async (tx, order) => {
      if (order.paymentStatus !== 'UNPAID')
        throw AppException.conflict('The order is already paid');
      if (!DELIVERED_STATUSES.includes(order.status)) {
        throw AppException.conflict('Payment is collected when the order is delivered');
      }
      await this.workflow.receive(tx, order, {
        amount: order.total,
        reference: dto.reference,
        receivedById: ctx.userId,
      });
    });
  }

  // ───────────── Customers ─────────────

  async listOwn(
    { tenantId, customerId }: CustomerContext,
    q: PaginationQueryDto,
  ): Promise<Paginated<CustomerOrderDto>> {
    const { page, pageSize, skip, take } = q.pagination;
    const sort = q.sortOrder ?? 'desc';
    const where: Prisma.OrderWhereInput = {
      tenantId,
      customerId,
      ...(q.search ? { number: { contains: q.search, mode: 'insensitive' } } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where,
        include: customerOrderInclude,
        orderBy: [{ createdAt: sort }, { id: sort }],
        skip,
        take,
      }),
      this.prisma.order.count({ where }),
    ]);
    const days = await this.returnDays(tenantId);
    return new Paginated(
      rows.map((o) => toCustomerOrderDto(o, days)),
      page,
      pageSize,
      total,
    );
  }

  async getOwn({ tenantId, customerId }: CustomerContext, id: string): Promise<CustomerOrderDto> {
    const order = await this.prisma.order.findFirst({
      where: { id, tenantId, customerId },
      include: customerOrderInclude,
    });
    if (!order) throw AppException.notFound('Order');
    return toCustomerOrderDto(order, await this.returnDays(tenantId));
  }

  async cancelOwn(customer: CustomerContext, id: string): Promise<CustomerOrderDto> {
    await this.prisma.transaction(async (tx) => {
      const order = await this.workflow.lock(tx, customer.tenantId, id);
      if (order.customerId !== customer.customerId) throw AppException.notFound('Order');
      if (!canCustomerCancel(order)) {
        throw AppException.conflict('This order can no longer be cancelled online');
      }
      await this.workflow.transition(tx, order, 'CANCELLED', 'CUSTOMER');
    });
    return this.getOwn(customer, id);
  }

  /**
   * Status of an order for anyone who knows its number and phone number. Order numbers are easy
   * to guess, so a wrong phone number gives the same answer as an unknown order.
   */
  async track(tenantId: string, dto: TrackOrderDto): Promise<OrderTrackingDto> {
    const order = await this.prisma.order.findUnique({
      where: { tenantId_number: { tenantId, number: dto.number } },
      include: customerOrderInclude,
    });
    if (!order?.address || !samePhone(order.address.phone, dto.phone)) {
      throw AppException.notFound('Order');
    }
    return toTrackingDto(order);
  }

  // ───────────── Shared ─────────────

  private async returnDays(tenantId: string): Promise<number> {
    return (await this.stores.find(tenantId))?.returnDays ?? 0;
  }

  /** Runs a change of a locked order for staff who can reach its warehouse. */
  staffChange(
    ctx: TenantContext,
    id: string,
    change: (tx: Tx, order: Order) => Promise<void>,
  ): Promise<OrderDto> {
    return this.prisma.transaction(async (tx) => {
      const order = await this.workflow.lock(tx, ctx.tenantId, id);
      await this.access.warehouse(ctx, order.warehouseId, tx);
      await change(tx, order);
      return toOrderDto(await tx.order.findUniqueOrThrow({ where: { id }, include: orderInclude }));
    });
  }
}
