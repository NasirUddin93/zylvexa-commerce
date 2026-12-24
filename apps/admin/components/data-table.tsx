import { Table, TBody, TD, TH, THead, TR } from '@zylvexa/ui';
import { type ReactNode } from 'react';
import { groupDigits } from '@/lib/format';

export interface Column<T> {
  header: string;
  cell: (row: T) => ReactNode;
  /** For numbers. */
  right?: boolean;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
}) {
  return (
    <Table>
      <THead>
        <TR>
          {columns.map((c) => (
            <TH key={c.header} className={c.right ? 'text-right' : undefined}>
              {c.header}
            </TH>
          ))}
        </TR>
      </THead>
      <TBody>
        {rows.map((row) => (
          <TR key={rowKey(row)}>
            {columns.map((c) => (
              <TD
                key={c.header}
                className={c.right ? 'whitespace-nowrap text-right tabular-nums' : undefined}
              >
                {groupDigits(c.cell(row))}
              </TD>
            ))}
          </TR>
        ))}
      </TBody>
    </Table>
  );
}
