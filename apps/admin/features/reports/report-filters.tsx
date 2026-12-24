'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { type WarehouseDto } from '@zylvexa/contracts';
import { Button, ErrorState, Field, Select } from '@zylvexa/ui';
import { createContext, type ReactNode, useContext, useState } from 'react';
import { DateRangeFields, useDateRange } from '@/components/date-range';
import { api, errorMessage } from '@/lib/api-client';

type Query = Record<string, string | undefined>;

function useFilterState() {
  const range = useDateRange();
  const [warehouseId, setWarehouseId] = useState('');
  return { range, warehouseId, setWarehouseId };
}

const Filters = createContext<ReturnType<typeof useFilterState> | null>(null);

/** Keeps the period and the warehouse when the user opens another report. */
export function ReportFiltersProvider({ children }: { children: ReactNode }) {
  return <Filters.Provider value={useFilterState()}>{children}</Filters.Provider>;
}

/** `query` is undefined while the period is not usable. Days are those of the business. */
export function useReportFilters(period = true) {
  const filters = useContext(Filters);
  if (!filters) throw new Error('useReportFilters needs a ReportFiltersProvider');
  const { range, warehouseId } = filters;
  const query: Query | undefined = !period
    ? { warehouseId }
    : range.valid
      ? { ...range.days, warehouseId }
      : undefined;
  return { ...filters, query };
}

/** One row of filters, with the download of what they select. */
export function ReportFilters({
  period = true,
  path,
  extra,
  children,
}: {
  /** False for reports about now. */
  period?: boolean;
  /** Report to download as CSV. */
  path?: string;
  /** Filters of this report only, also sent with the download. */
  extra?: Query;
  children?: ReactNode;
}) {
  const { range, warehouseId, setWarehouseId, query } = useReportFilters(period);
  const warehouses = useQuery({
    queryKey: ['warehouses'],
    queryFn: () => api.get<WarehouseDto[]>('/warehouses'),
  });
  const download = useMutation({
    mutationFn: () => api.download(path!, { ...query, ...extra, format: 'csv' }),
  });

  const rest = (
    <>
      {(warehouses.data?.length ?? 0) > 1 ? (
        <Field label="Warehouse" htmlFor="report-warehouse">
          <Select
            id="report-warehouse"
            value={warehouseId}
            onChange={(e) => setWarehouseId(e.target.value)}
          >
            <option value="">All warehouses</option>
            {warehouses.data!.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      {children}
      {path ? (
        <Button
          className="self-end"
          variant="outline"
          disabled={!query || download.isPending}
          onClick={() => download.mutate()}
        >
          {download.isPending ? 'Preparing…' : 'Download CSV'}
        </Button>
      ) : null}
    </>
  );
  return (
    <div className="space-y-4 print:hidden">
      {period ? (
        <DateRangeFields range={range}>{rest}</DateRangeFields>
      ) : (
        <div className="flex flex-wrap gap-4">{rest}</div>
      )}
      {download.error ? <ErrorState message={errorMessage(download.error)} /> : null}
    </div>
  );
}

export function ReportSelect({
  id,
  label,
  value,
  options,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  options: Record<string, string>;
  onChange: (value: string) => void;
}) {
  return (
    <Field label={label} htmlFor={id}>
      <Select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        {Object.entries(options).map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </Select>
    </Field>
  );
}

export const CHANNELS = { '': 'All sales', POS: 'Counter (POS)', ONLINE: 'Online' };
