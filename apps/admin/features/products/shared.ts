import { type ProductStatus } from '@zylvexa/contracts';
import { z } from 'zod';

export const STATUS_VARIANT: Record<ProductStatus, 'success' | 'secondary' | 'warning' | 'danger'> =
  { ACTIVE: 'success', DRAFT: 'secondary', INACTIVE: 'warning', ARCHIVED: 'danger' };

export const money = z
  .string()
  .trim()
  .regex(/^\d{1,15}(\.\d{1,4})?$/, 'Use a number like 1250.00');

export const taxRate = z
  .string()
  .trim()
  .regex(/^\d{1,3}(\.\d{1,4})?$/, 'Percent, e.g. 15');

/** { Size: "L", Color: "Red" } → "Size: L, Color: Red" */
export const formatOptions = (options: Record<string, string>) =>
  Object.entries(options)
    .map(([name, value]) => `${name}: ${value}`)
    .join(', ');

/** The reverse of `formatOptions`; null when the text does not have that form. */
export function parseOptions(text: string): Record<string, string> | null {
  const options: Record<string, string> = {};
  for (const part of text.split(',')) {
    if (!part.trim()) continue;
    const at = part.indexOf(':');
    const name = part.slice(0, at).trim();
    const value = part.slice(at + 1).trim();
    if (at < 1 || !name || !value || name in options) return null;
    options[name] = value;
  }
  return options;
}
