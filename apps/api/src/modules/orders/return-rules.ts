import { type OrderItem, type OrderReturnItem, Prisma } from '@prisma/client';
import { type OrderReturnStatus, type OrderStatus } from '@zylvexa/contracts';

const DAY_MS = 24 * 60 * 60_000;

type ReturnRow = {
  status: OrderReturnStatus;
  items: Pick<
    OrderReturnItem,
    'orderItemId' | 'quantity' | 'restockedQuantity' | 'discardedQuantity'
  >[];
};

/** What really came back once the return is received; until then what is expected. */
export const returnedQuantity = (status: OrderReturnStatus, i: ReturnRow['items'][number]) =>
  status === 'RECEIVED' ? i.restockedQuantity + i.discardedQuantity : i.quantity;

/** How much of each order item can still be returned. Open returns already count. */
export function returnableItems<T extends Pick<OrderItem, 'id' | 'quantity'>>(
  items: T[],
  returns: ReturnRow[],
): { item: T; quantity: number }[] {
  const open = returns.filter((r) => r.status !== 'REJECTED' && r.status !== 'CANCELLED');
  return items
    .map((item) => ({
      item,
      quantity: open
        .flatMap((r) => r.items.map((i) => ({ i, status: r.status })))
        .filter(({ i }) => i.orderItemId === item.id)
        .reduce((left, { i, status }) => left - returnedQuantity(status, i), item.quantity),
    }))
    .filter((i) => i.quantity > 0);
}

/** Staff can also take back a parcel that was not delivered. */
export const canStaffReturn = (status: OrderStatus) =>
  status === 'DELIVERED' || status === 'PARTIALLY_RETURNED' || status === 'FAILED';

/** Customers can ask for a number of days after delivery, which the store decides. */
export function canCustomerReturn(
  o: { status: OrderStatus; history: { toStatus: OrderStatus; createdAt: Date }[] },
  returnDays: number,
  now = Date.now(),
): boolean {
  if (o.status !== 'DELIVERED' && o.status !== 'PARTIALLY_RETURNED') return false;
  const delivered = o.history.find((h) => h.toStatus === 'DELIVERED');
  return !!delivered && now < delivered.createdAt.getTime() + returnDays * DAY_MS;
}

/** What the customer paid for these goods, with tax. The delivery fee is not part of it. */
export function returnValue(
  lines: {
    quantity: number;
    item: Pick<OrderItem, 'quantity' | 'subtotal' | 'discountTotal' | 'taxTotal'>;
  }[],
): Prisma.Decimal {
  return lines.reduce(
    (sum, { quantity, item }) =>
      sum.add(
        item.subtotal.sub(item.discountTotal).add(item.taxTotal).mul(quantity).div(item.quantity),
      ),
    new Prisma.Decimal(0),
  );
}
