import { HttpStatus, Injectable } from '@nestjs/common';
import { type CustomerOrderDto } from '@zylvexa/contracts';
import { addDecimal, compareDecimal, deliveryFeeFor } from '@zylvexa/shared-utils';
import { type CustomerContext } from '../../common/context/customer-context';
import { AppException } from '../../common/errors/app.exception';
import { nextDocumentNumber } from '../../common/utils/document-number';
import { MAX_AMOUNT } from '../../common/utils/money';
import { uuidv7 } from '../../common/utils/uuid';
import { PrismaService, type Tx } from '../../database/prisma.service';
import { OutboxService } from '../../infrastructure/outbox/outbox.service';
import { AuditService } from '../audit-logs/audit.service';
import { type CartLine, CartService } from '../cart/cart.service';
import { orderTotals } from '../cart/order-totals';
import { toAddress } from '../customers/customer.mapper';
import { ONLINE_ORDER_REFERENCE, ReservationsService } from '../inventory/reservations.service';
import { PaymentAccountsService } from '../payments/payment-accounts.service';
import { OnlineStoreService, toZones } from '../storefront/online-store.service';
import { type CheckoutDto } from './dto/order.dto';
import { PAYMENT_WINDOW_MS } from './order-state';
import { customerOrderInclude, toCustomerOrderDto } from './order.mapper';

/** Says which products are short, but not how many are left: that is not public. */
function outOfStock(variantIds: string[]) {
  return new AppException(
    'INSUFFICIENT_STOCK',
    'Some products are no longer available in this quantity',
    HttpStatus.CONFLICT,
    variantIds.map((variantId) => ({ variantId })),
  );
}

/**
 * Turns a cart into an order. Pricing, the stock hold, the order and emptying the cart commit in
 * one transaction. The ledger locks each balance row, so two customers can never both get the
 * last unit, and the locked cart cannot be ordered twice.
 */
@Injectable()
export class CheckoutService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stores: OnlineStoreService,
    private readonly carts: CartService,
    private readonly reservations: ReservationsService,
    private readonly outbox: OutboxService,
    private readonly audit: AuditService,
    private readonly paymentAccounts: PaymentAccountsService,
  ) {}

  async place(customer: CustomerContext, dto: CheckoutDto): Promise<CustomerOrderDto> {
    const { tenantId, customerId, currency } = customer;
    return this.prisma.transaction(async (tx) => {
      const store = await this.stores.requireOpen(tx, tenantId);
      const lines = await this.carts.lockLines(tx, customer, store);
      this.assertOrderable(lines);
      const deliveryFee = deliveryFeeFor(
        { deliveryFee: store.deliveryFee.toFixed(), deliveryZones: toZones(store) },
        dto.shippingAddress,
      );
      const totals = orderTotals(lines, deliveryFee, currency);
      if (compareDecimal(totals.total, dto.expectedTotal) !== 0) {
        throw AppException.conflict('Prices have changed. Review your cart and try again', [
          { expectedTotal: dto.expectedTotal, total: totals.total },
        ]);
      }
      if (compareDecimal(addDecimal(totals.total, totals.discountTotal), MAX_AMOUNT) > 0) {
        throw AppException.badRequest('The total amount is too large');
      }
      const online = dto.paymentMethod === 'ONLINE';
      if (online) await this.paymentAccounts.assertPayable(tx, tenantId, totals.total, currency);

      const id = uuidv7();
      await this.holdStock(tx, tenantId, id, store.warehouseId, lines);
      // Taken last: the counter row stays locked until commit and all checkouts of a store share it.
      const number = await nextDocumentNumber(tx, tenantId, 'order', 'ORD');
      await tx.order.create({
        data: {
          id,
          tenantId,
          number,
          customerId,
          warehouseId: store.warehouseId,
          paymentMethod: dto.paymentMethod,
          paymentDueAt: online ? new Date(Date.now() + PAYMENT_WINDOW_MS) : null,
          // An order that costs nothing has nothing to collect.
          paymentStatus: compareDecimal(totals.total, '0') === 0 ? 'PAID' : 'UNPAID',
          currency,
          ...totals,
          note: dto.note,
        },
      });
      await tx.orderItem.createMany({
        data: lines.map((l) => ({
          tenantId,
          orderId: id,
          variantId: l.variantId,
          sku: l.sku,
          productName: l.productName,
          variantName: l.variantName,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
          unitCost: l.unitCost,
          taxRate: l.taxRate,
          subtotal: l.subtotal,
          discountTotal: l.discountTotal,
          taxTotal: l.taxTotal,
        })),
      });
      await tx.orderAddress.create({
        data: { ...toAddress(dto.shippingAddress), tenantId, orderId: id },
      });
      await tx.orderStatusHistory.create({ data: { tenantId, orderId: id, toStatus: 'PENDING' } });
      await this.carts.clear(tx, customer);

      await this.outbox.publish(tx, 'order.placed', { orderId: id }, tenantId);
      await this.audit.record(
        {
          action: 'order.placed',
          entityType: 'order',
          entityId: id,
          metadata: { number, customerId, currency, total: totals.total },
        },
        tx,
      );
      return toCustomerOrderDto(
        await tx.order.findUniqueOrThrow({ where: { id }, include: customerOrderInclude }),
        store.returnDays,
      );
    });
  }

  private assertOrderable(lines: CartLine[]): void {
    if (lines.length === 0) throw AppException.badRequest('Your cart is empty');
    const unavailable = lines.filter((l) => l.issue === 'UNAVAILABLE');
    if (unavailable.length > 0) {
      throw AppException.conflict(
        'Some products are no longer sold. Remove them from your cart',
        unavailable.map((l) => ({ variantId: l.variantId })),
      );
    }
    // Reports every short line at once. The ledger checks again under lock.
    const short = lines.filter((l) => l.issue === 'INSUFFICIENT_STOCK');
    if (short.length > 0) throw outOfStock(short.map((l) => l.variantId));
  }

  /**
   * The hold has no expiry of its own: it ends when the order ships or is cancelled. Orders that
   * are not paid online in time are cancelled, so order and stock never disagree.
   */
  private async holdStock(
    tx: Tx,
    tenantId: string,
    orderId: string,
    warehouseId: string,
    lines: CartLine[],
  ): Promise<void> {
    try {
      await this.reservations.hold(
        tx,
        { tenantId, referenceType: ONLINE_ORDER_REFERENCE, referenceId: orderId },
        warehouseId,
        lines
          .filter((l) => l.trackInventory)
          .map(({ variantId, quantity }) => ({ variantId, quantity })),
      );
    } catch (err) {
      if (!(err instanceof AppException) || err.code !== 'INSUFFICIENT_STOCK') throw err;
      throw outOfStock((err.details as { variantId: string }[]).map((d) => d.variantId));
    }
  }
}
