import { StreamableFile } from '@nestjs/common';

export type CsvColumn<T> = [header: string, value: (row: T) => string | number | null];

/** Spreadsheets run text that starts like a formula, and customers choose their own names. */
function cell(value: string | number | null): string {
  if (value === null) return '';
  const text = String(value);
  const safe = /^[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function toCsv<T>(columns: CsvColumn<T>[], rows: T[]): string {
  const lines = [
    columns.map(([header]) => cell(header)),
    ...rows.map((row) => columns.map(([, value]) => cell(value(row)))),
  ];
  // The byte order mark makes Excel read Bengali and other scripts correctly.
  return `\uFEFF${lines.map((line) => line.join(',')).join('\r\n')}\r\n`;
}

export const csvFile = (name: string, csv: string) =>
  new StreamableFile(Buffer.from(csv, 'utf8'), {
    type: 'text/csv; charset=utf-8',
    disposition: `attachment; filename="${name}.csv"`,
  });
