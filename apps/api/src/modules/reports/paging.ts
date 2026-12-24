import { AppException } from '../../common/errors/app.exception';
import { Paginated } from '../../common/http/paginated';

export interface Paging {
  page: number;
  pageSize: number;
  skip: number;
  take: number;
}

const MAX_EXPORT_ROWS = 50_000;

/** Everything on one page, for a file. */
export const ALL_ROWS: Paging = {
  page: 1,
  pageSize: MAX_EXPORT_ROWS,
  skip: 0,
  take: MAX_EXPORT_ROWS,
};

/** A page of raw rows that carry the number of all rows. A file is never cut off silently. */
export function pageOf<R extends { total: number }, T>(
  rows: R[],
  paging: Paging,
  map: (row: R) => T,
): Paginated<T> {
  const total = rows[0]?.total ?? 0;
  if (paging === ALL_ROWS && total > rows.length) {
    throw AppException.badRequest(
      `This file would have ${total} rows, more than ${MAX_EXPORT_ROWS}. Choose a shorter period or one warehouse`,
    );
  }
  return new Paginated(rows.map(map), paging.page, paging.pageSize, total);
}
