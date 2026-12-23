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
import { decimalToString } from '../../common/utils/serialize';
import { PrismaService, type Tx } from '../../database/prisma.service';
import { OutboxService } from '../../infrastructure/outbox/outbox.service';
import { AuditService } from '../audit-logs/audit.service';
import { InventoryAccessService } from '../inventory/inventory-access.service';
import { ONLINE_ORDER_REFERENCE, ReservationsService } from '../inventory/reservations.service';
import {
  type CancelOrderDto,
  type ChangeOrderStatusDto,
  type ListOrdersDto,
  type RecordOrderPaymentDto,
  type TrackOrderDto,
} from './dto/order.dto';
import { assertOrderTransition, canCustomerCancel } from './order-state';
import {
  customerOrderInclude,
  orderInclude,
  toCustomerOrderDto,
  toOrderDto,
  toTrackingDto,
} from './order.mapper';
import { samePhone } from './phone';

/**
 * Orders after checkout. Every change locks the order row first, so status, stock and payment
 * always agree. Staff see the orders of warehouses in their branches; customers see their own.
 */
@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: InventoryAccessService,
    private readonly reservations: ReservationsService,
    private readonly outbox: OutboxService,
    private readonly audit: AuditService,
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
      this.transition(tx, order, dto.status, ctx.userId, dto.note),
    );
  }

  cancel(ctx: TenantContext, id: string, dto: CancelOrderDto): Promise<OrderDto> {
    return this.staffChange(ctx, id, (tx, order) =>
      this.transition(tx, order, 'CANCELLED', ctx.userId, dto.reason),
    );
  }

  /** Records that the whole amount was collected. It is due on delivery, so not before. */
  recordPayment(ctx: TenantContext, id: string, dto: RecordOrderPaymentDto): Promise<OrderDto> {
    return this.staffChange(ctx, id, async (tx, order) => {
      if (order.paymentStatus === 'PAID') throw AppException.conflict('The order is already paid');
      if (order.status !== 'DELIVERED') {
        throw AppException.conflict('Payment is collected when the order is delivered');
      }
      await tx.orderPayment.create({
        data: {
          tenantId: ctx.tenantId,
          orderId: id,
          method: order.paymentMethod,
          amount: order.total,
          reference: dto.reference,
          receivedById: ctx.userId,
        },
      });
      await tx.order.update({ where: { id }, data: { paymentStatus: 'PAID' } });
      await this.audit.record(
        {
          action: 'order.payment_recorded',
          entityType: 'order',
          entityId: id,
          metadata: {
            number: order.number,
            method: order.paymentMethod,
            currency: order.currency,
            amount: decimalToString(order.total),
          },
        },
        tx,
      );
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
    return new Paginated(rows.map(toCustomerOrderDto), page, pageSize, total);
  }

  async getOwn({ tenantId, customerId }: CustomerContext, id: string): Promise<CustomerOrderDto> {
    const order = await this.prisma.order.findFirst({
      where: { id, tenantId, customerId },
      include: customerOrderInclude,
    });
    if (!order) throw AppException.notFound('Order');
    return toCustomerOrderDto(order);
  }

  async cancelOwn(customer: CustomerContext, id: string): Promise<CustomerOrderDto> {
    await this.prisma.transaction(async (tx) => {
      const order = await this.lock(tx, customer.tenantId, id);
      if (order.customerId !== customer.customerId) throw AppException.notFound('Order');
      if (!canCustomerCancel(order.status)) {
        throw AppException.conflict('This order can no longer be cancelled online');
      }
      await this.transition(tx, order, 'CANCELLED', null);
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

  private staffChange(
    ctx: TenantContext,
    id: string,
    change: (tx: Tx, order: Order) => Promise<void>,
  ): Promise<OrderDto> {
    return this.prisma.transaction(async (tx) => {
      const order = await this.lock(tx, ctx.tenantId, id);
      await this.access.warehouse(ctx, order.warehouseId, tx);
      await change(tx, order);
      return toOrderDto(await tx.order.findUniqueOrThrow({ where: { id }, include: orderInclude }));
    });
  }

  private async lock(tx: Tx, tenantId: string, id: string): Promise<Order> {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM orders WHERE id = ${id}::uuid AND tenant_id = ${tenantId}::uuid FOR UPDATE`;
    if (locked.length === 0) throw AppException.notFound('Order');
    return tx.order.findUniqueOrThrow({ where: { id } });
  }

  /** Moves a locked order on, together with its stock. `staffId` is null for the customer. */
  private async transition(
    tx: Tx,
    order: Order,
    to: OrderStatus,
    staffId: string | null,
    note?: string,
  ): Promise<void> {
    const { id, tenantId, number, status: from } = order;
    assertOrderTransition(from, to);
    const hold = { tenantId, referenceType: ONLINE_ORDER_REFERENCE, referenceId: id } as const;
    if (to === 'SHIPPED') {
      await this.reservations.consumeHold(tx, hold, { note: number, actorId: staffId });
    } else if (to === 'CANCELLED') {
      await this.reservations.releaseHold(tx, hold);
    }
    await tx.order.update({
      where: { id },
      data: { status: to, fulfillmentStatus: to === 'SHIPPED' ? 'FULFILLED' : undefined },
    });
    await tx.orderStatusHistory.create({
      data: { tenantId, orderId: id, fromStatus: from, toStatus: to, note, changedById: staffId },
    });
    await this.outbox.publish(tx, 'order.status_changed', { orderId: id, status: to }, tenantId);
    await this.audit.record(
      {
        action: 'order.status_changed',
        entityType: 'order',
        entityId: id,
        metadata: { number, from, to, note, byCustomer: staffId === null },
      },
      tx,
    );
  }
}
