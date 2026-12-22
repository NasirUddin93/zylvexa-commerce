import type { PaginationMeta } from '@zylvexa/contracts';
import Link from 'next/link';

export function Pager({
  meta,
  basePath,
  params = {},
}: {
  meta: PaginationMeta | null;
  basePath: string;
  params?: Record<string, string | undefined>;
}) {
  if (!meta || meta.totalPages <= 1) return null;
  const href = (page: number) => {
    const qs = new URLSearchParams(
      Object.entries({ ...params, page: String(page) }).filter(([, v]) => v) as [string, string][],
    );
    return `${basePath}?${qs}`;
  };
  return (
    <nav aria-label="Pagination" className="mt-8 flex items-center justify-center gap-4 text-sm">
      {meta.page > 1 ? (
        <Link className="underline" href={href(meta.page - 1)}>
          ← Previous
        </Link>
      ) : null}
      <span>
        Page {meta.page} of {meta.totalPages}
      </span>
      {meta.page < meta.totalPages ? (
        <Link className="underline" href={href(meta.page + 1)}>
          Next →
        </Link>
      ) : null}
    </nav>
  );
}
