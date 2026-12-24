import { Injectable } from '@nestjs/common';
import { type Order, type Prisma } from '@prisma/client';
import {
  type CustomerOrderDto,
  type OrderDto,
  type OrderReturnListItemDto,
  type OrderReturnStatus,
} from '@zylvexa/contracts';
import { type CustomerContext } from '../../common/context/customer-context';
import { type TenantContext } from '../../common/context/tenant-context';
import { AppException } from '../../common/errors/app.exception';
import { Paginated } from '../../common/http/paginated';
import { nextDocumentNumber } from '../../common/utils/document-number';
import { PrismaService, type Tx } from '../../database/prisma.service';
import { OutboxService } from '../../infrastructure/outbox/outbox.service';
import { AuditService } from '../audit-logs/audit.service';
import { InventoryAccessService } from '../inventory/inventory-access.service';
import { StockLedgerService } from '../inventory/stock-ledger.service';
import { OrderWorkflowService } from '../orders/order-workflow.service';
import { returnInclude, toReturnDto } from '../orders/order.mapper';
import { OrdersService } from '../orders/orders.service';
import { canCustomerReturn, canStaffReturn, returnableItems } from '../orders/return-rules';
import { OnlineStoreService } from '../storefront/online-store.service';
import {
  type CreateReturnDto,
  type DecideReturnDto,
  type ListReturnsDto,
  type ReceiveReturnDto,
} from './dto/return.dto';

/**
 * Goods that come back. Nothing returns to stock by itself: staff inspect what arrived and say for
 * every product how much can be sold again. Every change locks the order first, so two returns
 * never cover the same goods and one return is never received twice. Refunds are a separate step.
 */
@Injectable()
export class ReturnsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: OrdersService,
    private readonly workflow: OrderWorkflowService,
    private readonly access: InventoryAccessService,
    private readonly ledger: StockLedgerService,
    private readonly stores: OnlineStoreService,
    private readonly outbox: OutboxService,
    private readonly audit: AuditService,
  ) {}

  async list(ctx: TenantContext, q: ListReturnsDto): Promise<Paginated<OrderReturnListItemDto>> {
    const { page, pageSize, skip, take } = q.pagination;
    const sort = q.sortOrder ?? 'desc';
    const contains = q.search ? { contains: q.search, mode: 'insensitive' as const } : undefined;
    const where: Prisma.OrderReturnWhereInput = {
      tenantId: ctx.tenantId,
      status: q.status,
      order: { warehouseId: await this.access.warehouseFilter(ctx, q.warehouseId) },
      ...(contains
        ? {
            OR: [
              { number: contains },
              { order: { number: contains } },
              { order: { customer: { name: contains } } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.orderReturn.findMany({
        where,
        include: { ...returnInclude, order: { include: { customer: true } } },
        orderBy: [{ createdAt: sort }, { id: sort }],
        skip,
        take,
      }),
      this.prisma.orderReturn.count({ where }),
    ]);
    return new Paginated(
      rows.map(({ order: { id, number, currency, customer }, ...row }) => ({
        ...toReturnDto(row, currency),
        order: { id, number, currency },
        customerName: customer.name,
      })),
      page,
      pageSize,
      total,
    );
  }

  /** A return that staff agreed with the customer, or a parcel that was not delivered. */
  create(ctx: TenantContext, orderId: string, dto: CreateReturnDto): Promise<OrderDto> {
    return this.orders.staffChange(ctx, orderId, async (tx, order) => {
      if (!canStaffReturn(order.status)) {
        throw AppException.conflict('Only an order that was sent can be returned');
      }
      await this.add(tx, order, dto, ctx.userId);
    });
  }

  async request(
    customer: CustomerContext,
    orderId: string,
    dto: CreateReturnDto,
  ): Promise<CustomerOrderDto> {
    const { tenantId, customerId } = customer;
    if (dto.reason === 'NOT_DELIVERED') throw AppException.badRequest('Choose another reason');
    await this.prisma.transaction(async (tx) => {
      const order = await this.workflow.lock(tx, tenantId, orderId);
      if (order.customerId !== customerId) throw AppException.notFound('Order');
      const store = await this.stores.find(tenantId, tx);
      const history = await tx.orderStatusHistory.findMany({ where: { tenantId, orderId } });
      if (!canCustomerReturn({ status: order.status, history }, store?.returnDays ?? 0)) {
        throw AppException.conflict('This order can no longer be returned online');
      }
      await this.add(tx, order, dto, null);
    });
    return this.orders.getOwn(customer, orderId);
  }

  decide(
    ctx: TenantContext,
    orderId: string,
    id: string,
    { approved, reply }: DecideReturnDto,
  ): Promise<OrderDto> {
    return this.change(ctx, orderId, id, ['REQUESTED'], async (tx, order, { number }) => {
      const status = approved ? 'APPROVED' : 'REJECTED';
      await tx.orderReturn.update({
        where: { id },
        data: { status, reply, decidedById: ctx.userId, decidedAt: new Date() },
      });
      await this.outbox.publish(
        tx,
        'order.return_decided',
        { orderId, returnId: id },
        order.tenantId,
      );
      await this.record(tx, order, id, 'order.return_decided', { returnNumber: number, status });
    });
  }

  cancel(ctx: TenantContext, orderId: string, id: string): Promise<OrderDto> {
    return this.change(
      ctx,
      orderId,
      id,
      ['REQUESTED', 'APPROVED'],
      async (tx, order, { number }) => {
        await tx.orderReturn.update({ where: { id }, data: { status: 'CANCELLED' } });
        await this.record(tx, order, id, 'order.return_cancelled', { returnNumber: number });
      },
    );
  }

  /** Staff have inspected what arrived. Only what they put back becomes available again. */
  receive(
    ctx: TenantContext,
    orderId: string,
    id: string,
    dto: ReceiveReturnDto,
  ): Promise<OrderDto> {
    return this.change(ctx, orderId, id, ['APPROVED'], async (tx, order, row) => {
      const { tenantId, warehouseId } = order;
      const lines = dto.items.map((arrived) => {
        const line = row.items.find((i) => i.orderItem.variantId === arrived.variantId);
        if (!line) throw AppException.badRequest('A product is not part of this return');
        if (arrived.restock + arrived.discard > line.quantity) {
          throw AppException.conflict(
            `More ${line.orderItem.productName} arrived than this return covers`,
          );
        }
        return { ...arrived, lineId: line.id, warehouseId };
      });
      if (!lines.some((l) => l.restock + l.discard > 0)) {
        throw AppException.badRequest('Nothing arrived. Cancel the return instead');
      }
      const tracked = await tx.productVariant.findMany({
        where: {
          tenantId,
          id: { in: lines.map((l) => l.variantId) },
          product: { trackInventory: true },
        },
        select: { id: true },
      });
      const hasStock = new Set(tracked.map((v) => v.id));
      for (const l of StockLedgerService.sortKeys(lines)) {
        await tx.orderReturnItem.update({
          where: { id: l.lineId },
          data: { restockedQuantity: l.restock, discardedQuantity: l.discard },
        });
        if (l.restock === 0 || !hasStock.has(l.variantId)) continue;
        await this.ledger.applyMovement(tx, {
          tenantId,
          warehouseId,
          variantId: l.variantId,
          quantity: l.restock,
          type: 'RETURN',
          referenceType: 'order_return',
          referenceId: id,
          note: `${row.number} of ${order.number}`,
          actorId: ctx.userId,
        });
      }
      await tx.orderReturn.update({
        where: { id },
        data: { status: 'RECEIVED', receivedById: ctx.userId, receivedAt: new Date() },
      });
      await this.record(tx, order, id, 'order.return_received', {
        returnNumber: row.number,
        items: lines.map(({ variantId, restock, discard }) => ({ variantId, restock, discard })),
      });
      // A failed delivery stays one, also when the parcel is back.
      if (order.status === 'FAILED') return;
      const to = await this.statusAfter(tx, order);
      if (to !== order.status) {
        await this.workflow.transition(tx, order, to, { staffId: ctx.userId }, row.number);
      }
    });
  }

  private async statusAfter(tx: Tx, { id, tenantId }: Order) {
    const { items, returns } = await tx.order.findFirstOrThrow({
      where: { id, tenantId },
      select: {
        items: true,
        // Only what is really back counts here.
        returns: { where: { status: 'RECEIVED' }, include: { items: true } },
      },
    });
    return returnableItems(items, returns).length ? 'PARTIALLY_RETURNED' : 'RETURNED';
  }

  /** The caller has locked the order. Without `staffId` the customer asked for the return. */
  private async add(tx: Tx, order: Order, dto: CreateReturnDto, staffId: string | null) {
    const { id: orderId, tenantId } = order;
    const items = await tx.orderItem.findMany({ where: { tenantId, orderId } });
    const returns = await tx.orderReturn.findMany({
      where: { tenantId, orderId },
      include: { items: true },
    });
    const returnable = returnableItems(items, returns);
    const lines = dto.items.map(({ variantId, quantity }) => {
      const found = returnable.find((r) => r.item.variantId === variantId);
      if (!found || quantity > found.quantity) {
        throw AppException.conflict('That is more than can still be returned of this order', [
          { variantId, returnable: found?.quantity ?? 0 },
        ]);
      }
      return { tenantId, orderItemId: found.item.id, quantity };
    });
    const number = await nextDocumentNumber(tx, tenantId, 'order_return', 'RET');
    const { id } = await tx.orderReturn.create({
      data: {
        tenantId,
        number,
        orderId,
        // Staff agree by creating it.
        status: staffId ? 'APPROVED' : 'REQUESTED',
        reason: dto.reason,
        note: dto.note,
        requestedById: staffId,
        decidedById: staffId,
        decidedAt: staffId ? new Date() : null,
      },
    });
    await tx.orderReturnItem.createMany({ data: lines.map((l) => ({ ...l, orderReturnId: id })) });
    await this.record(tx, order, id, 'order.return_created', {
      returnNumber: number,
      reason: dto.reason,
      byCustomer: !staffId,
    });
  }

  private change(
    ctx: TenantContext,
    orderId: string,
    id: string,
    from: OrderReturnStatus[],
    change: (
      tx: Tx,
      order: Order,
      row: Prisma.OrderReturnGetPayload<{ include: typeof returnInclude }>,
    ) => Promise<void>,
  ): Promise<OrderDto> {
    return this.orders.staffChange(ctx, orderId, async (tx, order) => {
      const row = await tx.orderReturn.findFirst({
        where: { id, orderId, tenantId: ctx.tenantId },
        include: returnInclude,
      });
      if (!row) throw AppException.notFound('Return');
      if (!from.includes(row.status)) {
        throw AppException.conflict('Someone has already handled this return');
      }
      await change(tx, order, row);
    });
  }

  private record(tx: Tx, order: Order, returnId: string, action: string, metadata: object) {
    return this.audit.record(
      {
        action,
        entityType: 'order',
        entityId: order.id,
        tenantId: order.tenantId,
        metadata: { number: order.number, returnId, ...metadata },
      },
      tx,
    );
  }
}
