import type { OrderItemDto } from '@zylvexa/contracts';
import { formatMoney } from '@zylvexa/shared-utils';

export function OrderItems({ items, currency }: { items: OrderItemDto[]; currency: string }) {
  return (
    <ul className="divide-y divide-slate-100 text-sm">
      {items.map((item) => (
        <li key={item.variantId} className="flex justify-between gap-4 py-2">
          <span>
            {item.quantity} × {item.productName}
            <span className="block text-slate-500">{item.variantName}</span>
          </span>
          <span className="whitespace-nowrap">{formatMoney(item.subtotal, currency)}</span>
        </li>
      ))}
    </ul>
  );
}
