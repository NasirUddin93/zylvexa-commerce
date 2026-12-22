import { Prisma } from '@prisma/client';

/** Decimal → canonical string (never a JS number). */
export function decimalToString(value: Prisma.Decimal | null | undefined): string {
  return value == null ? '0' : value.toFixed();
}

export function iso(date: Date | null | undefined): string | null {
  return date ? date.toISOString() : null;
}
