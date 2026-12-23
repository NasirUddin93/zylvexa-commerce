import { type QueryClient } from '@tanstack/react-query';

/** Sales change stock, so inventory screens must refresh too. */
export function refreshPos(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ['pos'] }),
    queryClient.invalidateQueries({ queryKey: ['inventory'] }),
  ]);
}
