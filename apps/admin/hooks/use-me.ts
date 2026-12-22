'use client';

import { useQuery } from '@tanstack/react-query';
import { type MeDto, type PermissionKey } from '@zylvexa/contracts';
import { api } from '@/lib/api-client';
import { useAuthStore } from '@/lib/auth-store';

export function useMe() {
  const token = useAuthStore((s) => s.accessToken);
  const tenantId = useAuthStore((s) => s.tenantId);
  return useQuery({
    queryKey: ['me', tenantId],
    queryFn: () => api.get<MeDto>('/auth/me'),
    enabled: !!token,
    staleTime: 60_000,
  });
}

/** UI-only permission check (hides controls). The API always re-checks authorization. */
export function useCan() {
  const { data } = useMe();
  const perms = new Set(data?.activeTenant?.permissions ?? []);
  return (p: PermissionKey) => perms.has(p);
}
