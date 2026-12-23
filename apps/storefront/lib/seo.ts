import 'server-only';
import type { PaginationMeta } from '@zylvexa/contracts';
import { notFound } from 'next/navigation';
import { requestHost } from './api';

/** Public address of the store being visited. Local addresses have no certificate. */
export async function siteOrigin(): Promise<string> {
  const host = await requestHost();
  return `${/(^|\.)localhost(:\d+)?$/.test(host) ? 'http' : 'https'}://${host}`;
}

/** The page number from the URL; anything that is not a positive whole number counts as page 1. */
export function parsePage(value: string | string[] | undefined): number {
  const page = Number(value);
  return Number.isSafeInteger(page) && page > 0 ? page : 1;
}

/** Each page of a list is its own canonical address, and page 1 is the plain one. */
export const pageCanonical = (path: string, page: number) =>
  page > 1 ? `${path}?page=${page}` : path;

/** Pages past the end are 404, so search engines do not index empty lists. */
export function assertPageExists(meta: PaginationMeta | null, page: number) {
  if (page > 1 && page > (meta?.totalPages ?? 1)) notFound();
}
