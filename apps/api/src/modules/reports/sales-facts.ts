import { Prisma } from '@prisma/client';
import { type SalesChannel } from '@zylvexa/contracts';
import { during, inWarehouses, type PeriodScope } from './report-scope.service';

/**
 * Everything that changed sales in a period, one row per product line, delivery fee or refund. All
 * sales reports add up these rows, so they always agree with each other.
 *
 *   SALE    a POS sale, or an online order on the day it shipped: when the goods left the stock
 *   FAILED  the parcel came back undelivered, so nothing was sold
 *   RETURN  goods received back. Revenue goes down for all of them, the cost only for those that went
 *           back into stock: damaged and missing goods are a loss
 *   REFUND  money given back beyond the value of the returned goods, e.g. the delivery fee
 *
 * Goods of a failed delivery reduce the cost when they are inspected and restocked, like a return.
 * The cost therefore always follows the stock ledger (inventory_movements).
 */
export function salesFacts(p: PeriodScope, channel?: SalesChannel): Prisma.Sql {
  const { tenantId } = p;
  const parts: Prisma.Sql[] = [];
  if (channel !== 'ONLINE') {
    parts.push(Prisma.sql`
      SELECT s.created_at AS at, 'SALE' AS kind, 'POS' AS channel, s.id AS sale_id,
        NULL::uuid AS customer_id, s.warehouse_id, s.currency, i.variant_id, i.quantity,
        i.subtotal AS gross, i.discount_total AS discounts, 0::numeric AS returns,
        0::numeric AS delivery_fees, 0::numeric AS refunds, i.tax_total AS tax,
        i.unit_cost * i.quantity AS cost,
        CASE WHEN i.unit_cost = 0 THEN i.quantity ELSE 0 END AS uncosted
      FROM pos_sales s
      JOIN pos_sale_items i ON i.tenant_id = s.tenant_id AND i.sale_id = s.id
      WHERE s.tenant_id = ${tenantId}::uuid AND ${during(Prisma.sql`s.created_at`, p)}
        AND ${inWarehouses(Prisma.sql`s.warehouse_id`, p)}`);
    parts.push(Prisma.sql`
      SELECT r.created_at, 'RETURN', 'POS', r.sale_id, NULL::uuid, r.warehouse_id, r.currency,
        i.variant_id, -(ri.restocked_quantity + ri.discarded_quantity), 0, 0, ri.net_total, 0, 0,
        -ri.tax_total, -i.unit_cost * ri.restocked_quantity, 0
      FROM pos_returns r
      JOIN pos_return_items ri ON ri.tenant_id = r.tenant_id AND ri.return_id = r.id
      JOIN pos_sale_items i ON i.tenant_id = ri.tenant_id AND i.id = ri.sale_item_id
      WHERE r.tenant_id = ${tenantId}::uuid AND ${during(Prisma.sql`r.created_at`, p)}
        AND ${inWarehouses(Prisma.sql`r.warehouse_id`, p)}`);
  }
  if (channel !== 'POS') {
    const order = Prisma.sql`'ONLINE', o.id, o.customer_id, o.warehouse_id, o.currency`;
    const visible = inWarehouses(Prisma.sql`o.warehouse_id`, p);
    const moved = (status: 'SHIPPED' | 'FAILED') => Prisma.sql`
      order_status_history h
      JOIN orders o ON o.tenant_id = h.tenant_id AND o.id = h.order_id
      WHERE h.tenant_id = ${tenantId}::uuid AND h.to_status = ${status}::"OrderStatus"
        AND ${during(Prisma.sql`h.created_at`, p)} AND ${visible}`;
    // One line of each order for its delivery fee, and one per product.
    const fee = Prisma.sql`NULL::uuid, 0, 0, 0, 0`;
    parts.push(
      Prisma.sql`
      SELECT m.at, 'SALE', m.channel, m.id, m.customer_id, m.warehouse_id, m.currency, i.variant_id,
        i.quantity, i.subtotal, i.discount_total, 0, 0, 0, i.tax_total, i.unit_cost * i.quantity,
        CASE WHEN i.unit_cost = 0 THEN i.quantity ELSE 0 END
      FROM (SELECT h.created_at AS at, ${order} FROM ${moved('SHIPPED')})
        AS m(at, channel, id, customer_id, warehouse_id, currency)
      JOIN order_items i ON i.tenant_id = ${tenantId}::uuid AND i.order_id = m.id`,
      Prisma.sql`
      SELECT h.created_at, 'SALE', ${order}, ${fee}, o.delivery_fee, 0, 0, 0, 0
      FROM ${moved('SHIPPED')}`,
      Prisma.sql`
      SELECT m.at, 'FAILED', m.channel, m.id, m.customer_id, m.warehouse_id, m.currency, i.variant_id,
        -i.quantity, 0, 0, i.subtotal - i.discount_total, 0, 0, -i.tax_total, 0, 0
      FROM (SELECT h.created_at AS at, ${order} FROM ${moved('FAILED')})
        AS m(at, channel, id, customer_id, warehouse_id, currency)
      JOIN order_items i ON i.tenant_id = ${tenantId}::uuid AND i.order_id = m.id`,
      Prisma.sql`
      SELECT h.created_at, 'FAILED', ${order}, ${fee}, -o.delivery_fee, 0, 0, 0, 0
      FROM ${moved('FAILED')}`,
      Prisma.sql`
      SELECT r.received_at, 'RETURN', ${order}, i.variant_id,
        -sold.back, 0, 0, (i.subtotal - i.discount_total) * sold.back / i.quantity, 0, 0,
        -i.tax_total * sold.back / i.quantity, -i.unit_cost * ri.restocked_quantity, 0
      FROM order_returns r
      JOIN orders o ON o.tenant_id = r.tenant_id AND o.id = r.order_id
      JOIN order_return_items ri ON ri.tenant_id = r.tenant_id AND ri.order_return_id = r.id
      JOIN order_items i ON i.tenant_id = r.tenant_id AND i.id = ri.order_item_id
      -- A failed delivery has already taken the sale back.
      CROSS JOIN LATERAL (SELECT CASE WHEN o.status = 'FAILED' THEN 0
        ELSE ri.restocked_quantity + ri.discarded_quantity END AS back) sold
      WHERE r.tenant_id = ${tenantId}::uuid AND r.status = 'RECEIVED'
        AND ${during(Prisma.sql`r.received_at`, p)} AND ${visible}`,
      Prisma.sql`
      SELECT x.at, 'REFUND', ${order}, ${fee}, 0, x.extra, 0, 0, 0
      FROM (${extraRefunds(tenantId)}) x
      JOIN orders o ON o.tenant_id = ${tenantId}::uuid AND o.id = x.order_id
      WHERE x.extra <> 0 AND ${during(Prisma.sql`x.at`, p)} AND ${visible}`,
    );
  }
  return Prisma.sql`
    SELECT * FROM (${Prisma.join(parts, ' UNION ALL ')}) AS facts(at, kind, channel, sale_id,
      customer_id, warehouse_id, currency, variant_id, quantity, gross, discounts, returns,
      delivery_fees, refunds, tax, cost, uncosted)`;
}

/**
 * An order loses the larger of two amounts: the value of the goods that came back, or the money that
 * was given back (without money the order never needed, such as a second payment). The goods are in
 * the RETURN rows, so this is what the refunds add to them, at the time of each return or refund. It
 * makes no difference which comes first or whether they are linked.
 */
const extraRefunds = (tenantId: string) => Prisma.sql`
  SELECT order_id, at,
    lost - lag(lost, 1, 0::numeric) OVER (PARTITION BY order_id ORDER BY at, id) - returned AS extra
  FROM (
    SELECT e.order_id, e.at, e.id, e.returned, greatest(
      sum(e.returned) OVER w,
      sum(e.refunded) OVER w - greatest(o.paid_total - o.total, 0)
    ) AS lost
    FROM (
      SELECT f.id, f.order_id, greatest(f.completed_at, h.created_at) AS at,
        f.amount AS refunded, 0::numeric AS returned
      FROM refunds f
      -- A refund before the order shipped reduces the sale on the day it is made.
      JOIN order_status_history h
        ON h.tenant_id = f.tenant_id AND h.order_id = f.order_id AND h.to_status = 'SHIPPED'
      WHERE f.tenant_id = ${tenantId}::uuid AND f.status = 'SUCCEEDED'
      UNION ALL
      SELECT r.id, r.order_id, r.received_at, 0,
        sum((i.subtotal - i.discount_total + i.tax_total)
          * (ri.restocked_quantity + ri.discarded_quantity) / i.quantity)
      FROM order_returns r
      JOIN order_return_items ri ON ri.tenant_id = r.tenant_id AND ri.order_return_id = r.id
      JOIN order_items i ON i.tenant_id = r.tenant_id AND i.id = ri.order_item_id
      WHERE r.tenant_id = ${tenantId}::uuid AND r.status = 'RECEIVED' AND EXISTS (
        SELECT 1 FROM refunds f WHERE f.tenant_id = r.tenant_id AND f.order_id = r.order_id
          AND f.status = 'SUCCEEDED')
      GROUP BY r.id, r.order_id, r.received_at
    ) e
    JOIN orders o ON o.tenant_id = ${tenantId}::uuid AND o.id = e.order_id AND o.status <> 'FAILED'
    WINDOW w AS (PARTITION BY e.order_id ORDER BY e.at, e.id ROWS UNBOUNDED PRECEDING)
  ) running`;
