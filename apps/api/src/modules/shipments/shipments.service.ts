import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { type Order, Prisma, type Shipment } from '@prisma/client';
import { type OrderDto, type ShipmentListItemDto, type ShipmentStatus } from '@zylvexa/contracts';
import { randomBytes } from 'node:crypto';
import { type TenantContext } from '../../common/context/tenant-context';
import { AppException } from '../../common/errors/app.exception';
import { ProviderUnavailableError } from '../../common/errors/provider-unavailable.error';
import { Paginated } from '../../common/http/paginated';
import { eachItem } from '../../common/utils/each-item';
import { PrismaService, type Tx } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { toAddress } from '../customers/customer.mapper';
import { InventoryAccessService } from '../inventory/inventory-access.service';
import { assertPaidForNextStep } from '../orders/order-state';
import { OrderWorkflowService } from '../orders/order-workflow.service';
import { toShipmentDto } from '../orders/order.mapper';
import { OrdersService } from '../orders/orders.service';
import { isOpenShipment, OPEN_SHIPMENTS } from '../orders/shipment-rules';
import { CourierAccountsService } from './courier-accounts.service';
import { type CourierKeys, type CourierState, type ParcelRequest } from './couriers/courier';
import { SteadfastCourier } from './couriers/steadfast.courier';
import { type CreateShipmentDto, type ListShipmentsDto } from './dto/shipment.dto';

const MINUTE_MS = 60_000;
const BATCH = 100;
/** Couriers change a parcel a few times a day. */
const RECHECK_MS = 30 * MINUTE_MS;
/** After this time somebody has to ask the courier in person. */
const GIVE_UP_MS = 60 * 24 * 60 * MINUTE_MS;

/**
 * Parcels. A booking is saved before it is requested, and an order has one open parcel at most, so
 * a crash or a lost answer can leave a parcel to look up, but never books a second one. What the
 * courier reports is written under the lock of the order and moves the order on.
 */
@Injectable()
export class ShipmentsService {
  private readonly logger = new Logger(ShipmentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: OrdersService,
    private readonly workflow: OrderWorkflowService,
    private readonly access: InventoryAccessService,
    private readonly accounts: CourierAccountsService,
    private readonly steadfast: SteadfastCourier,
    private readonly audit: AuditService,
  ) {}

  // ───────────── Staff ─────────────

  async list(ctx: TenantContext, q: ListShipmentsDto): Promise<Paginated<ShipmentListItemDto>> {
    const { page, pageSize, skip, take } = q.pagination;
    const sort = q.sortOrder ?? 'desc';
    const contains = q.search ? { contains: q.search, mode: 'insensitive' as const } : undefined;
    const where: Prisma.ShipmentWhereInput = {
      tenantId: ctx.tenantId,
      status: q.status,
      order: { warehouseId: await this.access.warehouseFilter(ctx, q.warehouseId) },
      ...(contains
        ? {
            OR: [
              { reference: contains },
              { trackingNumber: contains },
              { order: { number: contains } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.shipment.findMany({
        where,
        include: { order: { include: { address: true } } },
        orderBy: [{ createdAt: sort }, { id: sort }],
        skip,
        take,
      }),
      this.prisma.shipment.count({ where }),
    ]);
    return new Paginated(
      rows.map(({ order: { id, number, status, currency, address }, ...shipment }) => ({
        ...toShipmentDto(shipment),
        order: { id, number, status, currency },
        recipient: {
          name: address?.recipientName ?? '',
          phone: address?.phone ?? '',
          city: address?.city ?? '',
        },
      })),
      page,
      pageSize,
      total,
    );
  }

  async create(ctx: TenantContext, orderId: string, dto: CreateShipmentDto): Promise<OrderDto> {
    const { tenantId, userId } = ctx;
    const booked = dto.courier === 'STEADFAST';
    // Asked for first, so an unusable account is reported before anything is saved.
    const keys = booked ? await this.accounts.forNewShipment(ctx) : null;
    let created: Shipment | null = null;
    let parcel: ParcelRequest | null = null;
    await this.orders.staffChange(ctx, orderId, async (tx, order) => {
      // The number of a parcel that left without one can be added later.
      if (order.status !== 'READY_TO_SHIP' && (booked || order.status !== 'SHIPPED')) {
        throw AppException.conflict('Only an order that is ready to ship can get a shipment');
      }
      assertPaidForNextStep(order);
      const open = await tx.shipment.count({
        where: { tenantId, orderId, status: { in: [...OPEN_SHIPMENTS] } },
      });
      if (open) throw AppException.conflict('This order already has a shipment');
      const unpaidCash =
        order.paymentMethod === 'CASH_ON_DELIVERY' && order.paymentStatus === 'UNPAID';
      const codAmount = unpaidCash ? order.total : new Prisma.Decimal(0);
      // Random, because several stores may share one courier account.
      const reference = `${order.number}-${randomBytes(4).toString('hex').toUpperCase()}`;
      if (booked) {
        const { address, items } = await tx.order.findUniqueOrThrow({
          where: { id: orderId },
          select: { address: true, items: { select: { quantity: true } } },
        });
        const recipient = toAddress(address!);
        const refusal = this.steadfast.refuses(recipient);
        if (refusal) throw AppException.conflict(refusal);
        parcel = {
          reference,
          recipient,
          codAmount: codAmount.toFixed(),
          itemCount: items.reduce((count, i) => count + i.quantity, 0),
        };
      }
      const status: ShipmentStatus = booked
        ? 'BOOKING'
        : order.status === 'SHIPPED'
          ? 'IN_TRANSIT'
          : 'BOOKED';
      created = await tx.shipment.create({
        data: {
          tenantId,
          orderId,
          courier: dto.courier,
          courierName: booked ? this.steadfast.name : dto.courierName!,
          status,
          reference,
          trackingNumber: booked ? null : dto.trackingNumber,
          trackingUrl: booked ? null : dto.trackingUrl,
          codAmount,
          createdById: userId,
        },
      });
      await tx.shipmentEvent.create({ data: { tenantId, shipmentId: created.id, status } });
      await this.record(tx, order, created, 'order.shipment_created');
    });
    if (keys) await this.book(keys, created!, parcel!);
    return this.orders.get(ctx, orderId);
  }

  /** Staff have cancelled the parcel at the courier, which cannot be done from here. */
  cancel(ctx: TenantContext, orderId: string, id: string): Promise<OrderDto> {
    return this.orders.staffChange(ctx, orderId, async (tx, order) => {
      const shipment = await this.own(tx, order, id);
      const onItsWay = shipment.courier !== 'OTHER' && order.status !== 'READY_TO_SHIP';
      if (!isOpenShipment(shipment.status) || onItsWay) {
        throw AppException.conflict('This shipment can no longer be cancelled');
      }
      await this.move(tx, shipment, 'CANCELLED');
      await this.record(tx, order, shipment, 'order.shipment_cancelled');
    });
  }

  /** Asks the courier now instead of waiting for the worker. */
  async refresh(ctx: TenantContext, orderId: string, id: string): Promise<OrderDto> {
    // Also checks access to the order.
    await this.orders.get(ctx, orderId);
    const shipment = await this.prisma.shipment.findFirst({
      where: { id, orderId, tenantId: ctx.tenantId },
    });
    if (!shipment) throw AppException.notFound('Shipment');
    await this.check(shipment).catch((err: unknown) => {
      if (!(err instanceof ProviderUnavailableError)) throw err;
      throw new AppException('CONFLICT', err.message, HttpStatus.CONFLICT);
    });
    return this.orders.get(ctx, orderId);
  }

  // ───────────── Worker ─────────────

  /** Asks about every open parcel. Overlapping runs are harmless. */
  async checkOpen(): Promise<number> {
    const ago = (ms: number) => new Date(Date.now() - ms);
    const due = await this.prisma.shipment.findMany({
      where: {
        courier: 'STEADFAST',
        status: { in: [...OPEN_SHIPMENTS] },
        // A younger booking may still be running.
        createdAt: { lt: ago(2 * MINUTE_MS), gt: ago(GIVE_UP_MS) },
        OR: [{ checkedAt: null }, { checkedAt: { lt: ago(RECHECK_MS) } }],
      },
      orderBy: { checkedAt: { sort: 'asc', nulls: 'first' } },
      take: BATCH,
    });
    return eachItem(due, this.logger, (shipment) => this.check(shipment).then(() => true));
  }

  /** Throws ProviderUnavailableError when there is no answer; then nothing changes. */
  async check(shipment: Shipment): Promise<void> {
    if (shipment.courier !== 'STEADFAST' || !isOpenShipment(shipment.status)) return;
    const keys = await this.accounts.keys(shipment.tenantId);
    const found = await this.steadfast.find(keys, shipment.reference);
    await this.underLock(shipment, (tx, order, current) => this.apply(tx, order, current, found));
  }

  // ───────────── Courier ─────────────

  private async book(keys: CourierKeys, shipment: Shipment, parcel: ParcelRequest) {
    const { id } = shipment;
    let booking: Awaited<ReturnType<SteadfastCourier['book']>>;
    try {
      booking = await this.steadfast.book(keys, parcel);
    } catch (err) {
      // The parcel may exist. It stays open until the courier or staff say what happened.
      const known = err instanceof ProviderUnavailableError;
      this.logger.error(`Shipment ${id} got no clear answer`, known ? err.message : err);
      await this.prisma.shipment.updateMany({
        where: { id, status: 'BOOKING' },
        data: { note: known ? err.message : 'The booking was interrupted' },
      });
      return;
    }
    await this.underLock(shipment, async (tx, order, current) => {
      if (booking.state === 'REFUSED') {
        await this.move(tx, current, 'REFUSED', { note: booking.reason });
        return;
      }
      const { trackingNumber, trackingUrl } = booking;
      const booked = order.status === 'SHIPPED' ? 'IN_TRANSIT' : 'BOOKED';
      const status = current.status === 'BOOKING' ? booked : current.status;
      await this.move(tx, current, status, { trackingNumber, trackingUrl, note: null });
    });
  }

  private async apply(tx: Tx, order: Order, shipment: Shipment, found: CourierState | null) {
    const checkedAt = new Date();
    if (!found?.status) {
      await tx.shipment.update({
        where: { id: shipment.id },
        data: {
          checkedAt,
          ...(found
            ? { courierStatus: found.courierStatus }
            : { note: `${shipment.courierName} does not know this parcel` }),
        },
      });
      return;
    }
    const { courierStatus } = found;
    const shipped = order.status === 'SHIPPED';
    let { status } = found as { status: ShipmentStatus };
    // Staff know best when the parcel left, and a parcel that never left does not come back.
    if (status === 'BOOKED' && shipped) status = 'IN_TRANSIT';
    if (status === 'RETURNED' && !shipped) status = 'CANCELLED';
    const note =
      shipment.status === 'BOOKING' && !shipment.trackingNumber
        ? `Look the tracking number up at ${shipment.courierName}`
        : shipment.note;
    await this.move(tx, shipment, status, { courierStatus, checkedAt, note });

    const says = `${shipment.courierName}: ${courierStatus.replaceAll('_', ' ')}`;
    if (status === 'RETURNED') {
      await this.workflow.transition(tx, order, 'FAILED', 'SYSTEM', says);
    } else if (status === 'DELIVERED') {
      let current = order;
      if (!shipped) {
        // Delivered, so it left. An order that was refunded meanwhile is for staff to sort out.
        if (order.status !== 'READY_TO_SHIP' || order.paymentStatus === 'REFUNDED') return;
        await this.workflow.transition(tx, order, 'SHIPPED', 'SYSTEM', says);
        current = { ...order, status: 'SHIPPED' };
      }
      await this.workflow.transition(tx, current, 'DELIVERED', 'SYSTEM', says);
    }
  }

  // ───────────── Shared ─────────────

  /** Reads the parcel again under the lock of its order, and stops if it is over. */
  private async underLock(
    { id, tenantId, orderId }: Shipment,
    change: (tx: Tx, order: Order, current: Shipment) => Promise<void>,
  ): Promise<void> {
    await this.prisma.transaction(async (tx) => {
      const order = await this.workflow.lock(tx, tenantId, orderId);
      const current = await tx.shipment.findUniqueOrThrow({ where: { id } });
      if (isOpenShipment(current.status)) await change(tx, order, current);
    });
  }

  private async move(
    tx: Tx,
    shipment: Shipment,
    status: ShipmentStatus,
    data: Pick<
      Prisma.ShipmentUpdateInput,
      'courierStatus' | 'checkedAt' | 'note' | 'trackingNumber' | 'trackingUrl'
    > = {},
  ): Promise<void> {
    const { id, tenantId } = shipment;
    await tx.shipment.update({ where: { id }, data: { ...data, status } });
    const courierStatus = (data.courierStatus as string | undefined) ?? shipment.courierStatus;
    if (status === shipment.status && courierStatus === shipment.courierStatus) return;
    await tx.shipmentEvent.create({ data: { tenantId, shipmentId: id, status, courierStatus } });
  }

  private async own(tx: Tx, { id: orderId, tenantId }: Order, id: string): Promise<Shipment> {
    const shipment = await tx.shipment.findFirst({ where: { id, tenantId, orderId } });
    if (!shipment) throw AppException.notFound('Shipment');
    return shipment;
  }

  private record(tx: Tx, order: Order, shipment: Shipment, action: string) {
    const { reference, courierName, trackingNumber } = shipment;
    return this.audit.record(
      {
        action,
        entityType: 'order',
        entityId: order.id,
        tenantId: order.tenantId,
        metadata: { number: order.number, reference, courierName, trackingNumber },
      },
      tx,
    );
  }
}
