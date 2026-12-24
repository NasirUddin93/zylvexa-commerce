'use client';

import { type SalesReportDto } from '@zylvexa/contracts';
import { formatMoney } from '@zylvexa/shared-utils';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  type TooltipContentProps,
  XAxis,
  YAxis,
} from 'recharts';

type Row = SalesReportDto['rows'][number];

/** Every day or month of the period, also those without sales. */
function periods(from: string, to: string, byMonth: boolean): string[] {
  const keys: string[] = [];
  const day = new Date(`${byMonth ? `${from.slice(0, 7)}-01` : from}T00:00:00Z`);
  const last = new Date(`${to}T00:00:00Z`);
  while (day <= last) {
    keys.push(day.toISOString().slice(0, byMonth ? 7 : 10));
    if (byMonth) day.setUTCMonth(day.getUTCMonth() + 1);
    else day.setUTCDate(day.getUTCDate() + 1);
  }
  return keys;
}

/** "2026-12-24" → "24 Dec", "2026-12" → "Dec 2026" */
function shortDate(key: string): string {
  const date = new Date(`${key.length === 7 ? `${key}-01` : key}T00:00:00Z`);
  return date.toLocaleDateString('en-GB', {
    timeZone: 'UTC',
    month: 'short',
    ...(key.length === 7 ? { year: 'numeric' } : { day: 'numeric' }),
  });
}

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 2 });
const full = new Intl.NumberFormat('en');

function PointTooltip({ active, payload }: Pick<TooltipContentProps, 'active' | 'payload'>) {
  const point = payload[0]?.payload as { key: string; row?: Row } | undefined;
  if (!active || !point) return null;
  const { key, row } = point;
  return (
    <div className="rounded-md border border-slate-200 bg-white p-3 text-xs text-slate-600 shadow-md">
      <p className="mb-1 font-medium text-slate-900">{shortDate(key)}</p>
      {row ? (
        <dl className="grid grid-cols-[auto_auto] gap-x-4 gap-y-0.5 tabular-nums">
          <dt>Revenue</dt>
          <dd className="text-right font-semibold text-slate-900">
            {formatMoney(row.revenue, row.currency)}
          </dd>
          <dt>Gross profit</dt>
          <dd className="text-right">{formatMoney(row.profit, row.currency)}</dd>
          <dt>Sales</dt>
          <dd className="text-right">{row.saleCount}</dd>
        </dl>
      ) : (
        'No sales'
      )}
    </div>
  );
}

/** Rows of one currency. The table below the chart has the same figures. */
export function RevenueChart({ rows, from, to }: { rows: Row[]; from: string; to: string }) {
  const byMonth = rows[0]?.key.length === 7;
  const byKey = new Map(rows.map((r) => [r.key, r]));
  // Numbers only place the bars. Everything written comes from the exact amounts.
  const data = periods(from, to, byMonth).map((key) => {
    const row = byKey.get(key);
    return { key, row, revenue: Number(row?.revenue ?? 0) };
  });
  const large = data.some((d) => Math.abs(d.revenue) >= 10_000);
  return (
    <div
      className="h-64"
      role="img"
      aria-label={`Revenue per ${byMonth ? 'month' : 'day'}; the table below has the figures`}
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="#e2e8f0" />
          <XAxis
            dataKey="key"
            tickFormatter={shortDate}
            tickLine={false}
            axisLine={false}
            minTickGap={24}
            tick={{ fontSize: 12, fill: '#64748b' }}
          />
          <YAxis
            width={52}
            tickLine={false}
            axisLine={false}
            tickFormatter={(v: number) => (large ? compact : full).format(v)}
            tick={{ fontSize: 12, fill: '#64748b' }}
          />
          <Tooltip content={PointTooltip} cursor={{ fill: '#f1f5f9' }} />
          <ReferenceLine y={0} stroke="#cbd5e1" />
          <Bar
            dataKey="revenue"
            fill="#257de0"
            maxBarSize={24}
            radius={[4, 4, 0, 0]}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
