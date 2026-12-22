import type { ReactNode } from 'react';
import { DashboardShell } from '@/components/dashboard-shell';
import { SessionGate } from '@/components/session-gate';

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <SessionGate>
      <DashboardShell>{children}</DashboardShell>
    </SessionGate>
  );
}
