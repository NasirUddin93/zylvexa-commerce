'use client';

import { useMutation } from '@tanstack/react-query';
import { useRef } from 'react';
import { api, newIdempotencyKey } from '@/lib/api-client';
import { useSingleFlight } from './use-single-flight';

/**
 * Posts with one Idempotency-Key per distinct body: sending the same form again after a lost
 * response cannot repeat the action, while a changed form counts as a new one.
 */
export function useIdempotentPost<T>(
  path: string,
  options: { onSuccess?: (data: T) => unknown; onSettled?: () => unknown } = {},
) {
  const last = useRef<{ body: string; key: string } | null>(null);
  const { mutateAsync, isPending, error } = useMutation({
    mutationFn: async (body: object) => {
      const json = JSON.stringify(body);
      if (last.current?.body !== json) last.current = { body: json, key: newIdempotencyKey() };
      const data = await api.post<T>(path, body, { idempotencyKey: last.current.key });
      last.current = null;
      return data;
    },
    ...options,
  });
  return { submit: useSingleFlight(mutateAsync), isPending, error };
}
