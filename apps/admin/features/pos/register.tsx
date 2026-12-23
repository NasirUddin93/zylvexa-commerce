'use client';

import { useQuery } from '@tanstack/react-query';
import { type PosSessionDto } from '@zylvexa/contracts';
import { ErrorState, LoadingState } from '@zylvexa/ui';
import { useMe } from '@/hooks/use-me';
import { api, errorMessage } from '@/lib/api-client';
import { OpenRegister } from './open-register';
import { SellScreen } from './sell-screen';

/** The cashier's own till: open it first, then sell. */
export function Register() {
  const { data: me } = useMe();
  const current = useQuery({
    queryKey: ['pos', 'current'],
    queryFn: () => api.get<PosSessionDto | null>('/pos/sessions/current'),
  });
  if (current.isLoading || !me?.activeTenant) return <LoadingState />;
  if (current.error) return <ErrorState message={errorMessage(current.error)} />;
  return current.data ? (
    <SellScreen key={current.data.id} session={current.data} />
  ) : (
    <OpenRegister currency={me.activeTenant.currency} />
  );
}
