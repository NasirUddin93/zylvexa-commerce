'use client';

import { ErrorState, Field, Input } from '@zylvexa/ui';
import { type ReactNode, useState } from 'react';
import { localDate } from '@/lib/format';

/** Local midnight at the start of the day, moved by `addDays`. */
function startOfDay(date: string, addDays = 0): Date {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d + addDays);
}

/** A period of whole local days for reports; starts as this month so far. */
export function useDateRange() {
  const [days, setDays] = useState(() => {
    const now = new Date();
    return {
      from: localDate(new Date(now.getFullYear(), now.getMonth(), 1)),
      to: localDate(now),
    };
  });
  const valid = !!days.from && !!days.to && days.from <= days.to;
  return {
    days,
    setDays,
    valid,
    // The API's end is exclusive, so the last day is included by ending at the next midnight.
    query: valid
      ? { from: startOfDay(days.from).toISOString(), to: startOfDay(days.to, 1).toISOString() }
      : undefined,
  };
}

/** From and To inputs; `children` adds more filters to the same row. */
export function DateRangeFields({
  range,
  children,
}: {
  range: ReturnType<typeof useDateRange>;
  children?: ReactNode;
}) {
  return (
    <>
      <div className="flex flex-wrap gap-4">
        {(['from', 'to'] as const).map((k) => (
          <Field key={k} label={k === 'from' ? 'From' : 'To'} htmlFor={`report-${k}`}>
            <Input
              id={`report-${k}`}
              type="date"
              value={range.days[k]}
              onChange={(e) => range.setDays((d) => ({ ...d, [k]: e.target.value }))}
            />
          </Field>
        ))}
        {children}
      </div>
      {range.valid ? null : (
        <ErrorState message="Choose a start date that is not after the end date." />
      )}
    </>
  );
}
