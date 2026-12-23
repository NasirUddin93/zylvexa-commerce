import type { OrderTotalsDto } from '@zylvexa/contracts';
import { compareDecimal, formatMoney } from '@zylvexa/shared-utils';

/** The amounts of a cart or an order. Discount and tax are shown only when there are any. */
export function Totals({ totals }: { totals: OrderTotalsDto }) {
  const { currency } = totals;
  const rows = [
    { label: 'Subtotal', amount: totals.subtotal, sign: '', always: true },
    { label: 'Discount', amount: totals.discountTotal, sign: '−', always: false },
    { label: 'Tax', amount: totals.taxTotal, sign: '', always: false },
    { label: 'Delivery', amount: totals.deliveryFee, sign: '', always: true },
  ].filter((row) => row.always || compareDecimal(row.amount, '0') !== 0);
  return (
    <dl className="space-y-1 text-sm">
      {rows.map(({ label, amount, sign }) => (
        <div key={label} className="flex justify-between">
          <dt>{label}</dt>
          <dd>
            {sign}
            {formatMoney(amount, currency)}
          </dd>
        </div>
      ))}
      <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-semibold">
        <dt>Total</dt>
        <dd>{formatMoney(totals.total, currency)}</dd>
      </div>
    </dl>
  );
}
