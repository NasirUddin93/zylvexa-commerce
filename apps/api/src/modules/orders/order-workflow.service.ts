import { Injectable } from '@nestjs/common';
import { type Order, type Prisma } from '@prisma/client';
import { type OrderStatus, type ShipmentStatus } from '@zylvexa/contracts';
import { AppException } from '../../common/errors/app.exception';
import { decimalToString } from '../../common/utils/serialize';
import { type Tx } from '../../database/prisma.service';
import { OutboxService } from '../../infrastructure/outbox/outbox.service';
import { AuditService } from '../audit-logs/audit.service';
import { ONLINE_ORDER_REFERENCE, ReservationsService } from '../inventory/reservations.service';
import { assertOrderTransition, assertPaidForNextStep, orderPaymentStatus } from './order-state';
import { OPEN_SHIPMENTS } from './shipment-rules';

/** Who changes an order: a staff member, its customer, or the system itself. */
export type OrderActor = { staffId: string } | 'CUSTOMER' | 'SYSTEM';

const staffIdOf = (by: OrderActor) => (typeof by === 'object' ? by.staffId : null);

/**
 * The only code that changes the status or the money of an order. Callers lock the order first and
 * pass the locked row, so status, stock and payment always agree.
 */
@Injectable()
export class OrderWorkflowService {
  constructor(
    private readonly reservations: ReservationsService,
    private readonly outbox: OutboxService,
    private readonly audit: AuditService,
  ) {}

  async lock(tx: Tx, tenantId: string, id: string): Promise<Order> {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM orders WHERE id = ${id}::uuid AND tenant_id = ${tenantId}::uuid FOR UPDATE`;
    if (locked.length === 0) throw AppException.notFound('Order');
    return tx.order.findUniqueOrThrow({ where: { id } });
  }

  /** Moves a locked order on, together with its stock. */
  async transition(
    tx: Tx,
    order: Order,
    to: OrderStatus,
    by: OrderActor,
    note?: string,
  ): Promise<void> {
    const { id, tenantId, number, status: from } = order;
    const staffId = staffIdOf(by);
    assertOrderTransition(from, to);
    if (to !== 'CANCELLED') assertPaidForNextStep(order);
    else if (await tx.shipment.count({ where: this.openShipment(order) })) {
      throw AppException.conflict('Cancel the shipment of this order first');
    }
    const hold = { tenantId, referenceType: ONLINE_ORDER_REFERENCE, referenceId: id } as const;
    if (to === 'SHIPPED') {
      await this.reservations.consumeHold(tx, hold, { note: number, actorId: staffId });
      await this.moveShipment(tx, order, 'IN_TRANSIT', 'BOOKED');
    } else if (to === 'CANCELLED') {
      await this.reservations.releaseHold(tx, hold);
      // Money that still arrives for these attempts is recorded and has to be refunded.
      await tx.payment.updateMany({
        where: { tenantId, orderId: id, status: 'PENDING' },
        data: { status: 'EXPIRED' },
      });
    }
    // The parcel ends with the order, also when staff report it before the courier does.
    if (to === 'DELIVERED') await this.moveShipment(tx, order, 'DELIVERED');
    if (to === 'FAILED') await this.moveShipment(tx, order, 'RETURNED');
    await tx.order.update({
      where: { id },
      data: { status: to, fulfillmentStatus: to === 'SHIPPED' ? 'FULFILLED' : undefined },
    });
    await tx.orderStatusHistory.create({
      data: {
        tenantId,
        orderId: id,
        fromStatus: from,
        toStatus: to,
        note,
        changedById: staffId,
        isAutomatic: by === 'SYSTEM',
      },
    });
    await this.outbox.publish(tx, 'order.status_changed', { orderId: id, status: to }, tenantId);
    await this.audit.record(
      {
        action: 'order.status_changed',
        entityType: 'order',
        entityId: id,
        tenantId,
        metadata: {
          number,
          from,
          to,
          note,
          byCustomer: by === 'CUSTOMER',
          bySystem: by === 'SYSTEM',
        },
      },
      tx,
    );
  }

  private openShipment({ id, tenantId }: Order): Prisma.ShipmentWhereInput {
    return { tenantId, orderId: id, status: { in: [...OPEN_SHIPMENTS] } };
  }

  private async moveShipment(tx: Tx, order: Order, to: ShipmentStatus, from?: ShipmentStatus) {
    const shipment = await tx.shipment.findFirst({ where: this.openShipment(order) });
    if (!shipment || (from && shipment.status !== from)) return;
    await tx.shipment.update({ where: { id: shipment.id }, data: { status: to } });
    await tx.shipmentEvent.create({
      data: { tenantId: order.tenantId, shipmentId: shipment.id, status: to },
    });
  }

  /** Records money received for a locked order and returns the changed order. */
  async receive(
    tx: Tx,
    order: Order,
    payment: {
      amount: Prisma.Decimal;
      reference?: string | null;
      /** Exactly one of these says where the money comes from. */
      receivedById?: string;
      paymentId?: string;
    },
  ): Promise<Order> {
    const { id, tenantId, number, currency, paymentMethod: method } = order;
    await tx.orderPayment.create({ data: { ...payment, tenantId, orderId: id, method } });
    const paidTotal = order.paidTotal.add(payment.amount);
    const changed = await tx.order.update({
      where: { id },
      data: {
        paidTotal,
        paymentStatus: orderPaymentStatus(order.total, paidTotal, order.refundedTotal),
      },
    });
    await this.audit.record(
      {
        action: 'order.payment_recorded',
        entityType: 'order',
        entityId: id,
        tenantId,
        metadata: { number, method, currency, amount: decimalToString(payment.amount) },
      },
      tx,
    );
    return changed;
  }

  /** Counts money that went back to the customer of a locked order. */
  async refunded(
    tx: Tx,
    order: Order,
    refund: { id: string; amount: Prisma.Decimal; channel: string },
  ): Promise<void> {
    const { id, tenantId, number, currency } = order;
    const refundedTotal = order.refundedTotal.add(refund.amount);
    await tx.order.update({
      where: { id },
      data: {
        refundedTotal,
        paymentStatus: orderPaymentStatus(order.total, order.paidTotal, refundedTotal),
      },
    });
    await this.outbox.publish(tx, 'order.refunded', { orderId: id, refundId: refund.id }, tenantId);
    await this.audit.record(
      {
        action: 'order.refunded',
        entityType: 'order',
        entityId: id,
        tenantId,
        metadata: {
          number,
          refundId: refund.id,
          channel: refund.channel,
          currency,
          amount: decimalToString(refund.amount),
        },
      },
      tx,
    );
  }
}
