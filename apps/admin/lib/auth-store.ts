'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface AuthState {
  /** Access token lives in memory only; the refresh token is an httpOnly cookie. */
  accessToken: string | null;
  tenantId: string | null;
  setAccessToken: (token: string | null) => void;
  setTenantId: (tenantId: string | null) => void;
  clear: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      accessToken: null,
      tenantId: null,
      setAccessToken: (accessToken) => set({ accessToken }),
      setTenantId: (tenantId) => set({ tenantId }),
      clear: () => set({ accessToken: null, tenantId: null }),
    }),
    // Only the selected business is persisted, never the token.
    { name: 'zylvexa-admin', partialize: (s) => ({ tenantId: s.tenantId }) },
  ),
);
