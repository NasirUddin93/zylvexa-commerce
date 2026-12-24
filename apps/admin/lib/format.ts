/** "WRONG_ITEM" → "Wrong item" */
export const humanize = (value: string) =>
  value.charAt(0) + value.slice(1).toLowerCase().replace(/_/g, ' ');

/** 12345 → "12,345"; everything else stays as it is. */
export const groupDigits = <T>(value: T) =>
  typeof value === 'number' ? value.toLocaleString('en') : value;

export const formatDateTime = (iso: string) => new Date(iso).toLocaleString();

/** YYYY-MM-DD in the browser's time zone. */
export function localDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
