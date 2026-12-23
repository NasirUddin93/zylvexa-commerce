'use client';

import { Button } from '@zylvexa/ui';

export function ErrorPage() {
  return (
    <div className="py-16 text-center">
      <h1 className="text-2xl font-bold">Something went wrong</h1>
      <p className="mt-2 text-sm text-slate-500">
        The store could not load this page. Wait a moment and try again.
      </p>
      <Button className="mt-4" onClick={() => window.location.reload()}>
        Try again
      </Button>
    </div>
  );
}
