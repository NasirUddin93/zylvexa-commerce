import { type PaginationMeta } from '@zylvexa/contracts';
import { buildPaginationMeta } from '@zylvexa/shared-utils';

/** Returned by list handlers; the response interceptor moves `meta` into the envelope. */
export class Paginated<T> {
  readonly meta: PaginationMeta;
  constructor(
    readonly items: T[],
    page: number,
    pageSize: number,
    total: number,
  ) {
    this.meta = buildPaginationMeta(page, pageSize, total);
  }
}
