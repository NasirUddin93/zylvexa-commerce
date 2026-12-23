'use client';

import { useRef } from 'react';

/**
 * Wraps a mutation's `mutateAsync` so calls made while one is running are ignored. A disabled
 * button is not enough: a fast double-click fires both clicks before React re-renders, and the
 * second request would show a conflict error for an action that worked. Errors stay available on
 * the mutation itself.
 */
export function useSingleFlight<T>(run: (arg: T) => Promise<unknown>): (arg: T) => void {
  const busy = useRef(false);
  return (arg) => {
    if (busy.current) return;
    busy.current = true;
    run(arg)
      .catch(() => undefined)
      .finally(() => {
        busy.current = false;
      });
  };
}
