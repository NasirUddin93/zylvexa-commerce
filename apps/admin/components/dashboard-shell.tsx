'use client';

import { useQueryClient } from '@tanstack/react-query';
import { PERMISSIONS, type PermissionKey } from '@zylvexa/contracts';
import { Badge, Button, cn, LoadingState, Select } from '@zylvexa/ui';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { type ReactNode, useEffect } from 'react';
import { useMe } from '@/hooks/use-me';
import { api } from '@/lib/api-client';
import { useAuthStore } from '@/lib/auth-store';

interface NavItem {
  label: string;
  href?: string;
  /** Shown to people who have any of these. */
  permission?: PermissionKey | PermissionKey[];
  /** Planned module, not yet built (shown disabled). */
  phase?: number;
}

const NAV: NavItem[] = [
  { label: 'Overview', href: '/dashboard' },
  {
    label: 'POS',
    href: '/pos',
    permission: [PERMISSIONS.POS_SELL, PERMISSIONS.REPORTS_VIEW],
  },
  { label: 'Orders', href: '/orders', permission: PERMISSIONS.ORDERS_READ },
  { label: 'Customers', href: '/customers', permission: PERMISSIONS.CUSTOMERS_READ },
  { label: 'Products', href: '/products', permission: PERMISSIONS.PRODUCTS_READ },
  { label: 'Categories', href: '/categories', permission: PERMISSIONS.PRODUCTS_READ },
  { label: 'Inventory', href: '/inventory', permission: PERMISSIONS.INVENTORY_READ },
  { label: 'Warehouses', href: '/warehouses', permission: PERMISSIONS.WAREHOUSES_READ },
  { label: 'Branches', href: '/branches', permission: PERMISSIONS.BRANCHES_READ },
  { label: 'Purchases', href: '/purchases', permission: PERMISSIONS.PURCHASES_READ },
  { label: 'Suppliers', href: '/suppliers', permission: PERMISSIONS.PURCHASES_READ },
  { label: 'Payments', permission: PERMISSIONS.ORDERS_READ, phase: 6 },
  { label: 'Shipping', permission: PERMISSIONS.ORDERS_READ, phase: 6 },
  { label: 'Returns', permission: PERMISSIONS.ORDERS_READ, phase: 6 },
  { label: 'Reports', permission: PERMISSIONS.REPORTS_VIEW, phase: 7 },
  { label: 'Employees', href: '/employees', permission: PERMISSIONS.MEMBERS_READ },
  { label: 'Roles & Permissions', href: '/roles', permission: PERMISSIONS.ROLES_READ },
  { label: 'Audit log', href: '/audit-logs', permission: PERMISSIONS.AUDIT_READ },
  { label: 'Settings', href: '/settings' },
  { label: 'Subscription', permission: PERMISSIONS.SUBSCRIPTION_MANAGE, phase: 7 },
];

export function DashboardShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const { tenantId, setTenantId, clear } = useAuthStore();
  const { data: me, isLoading } = useMe();

  useEffect(() => {
    if (isLoading || !me) return;
    // No (or no longer valid) business selection → choose one.
    if (!tenantId || !me.activeTenant) {
      if (me.tenants.length === 1) setTenantId(me.tenants[0].id);
      else router.replace('/select-business');
    }
  }, [isLoading, me, tenantId, setTenantId, router]);

  if (isLoading || !me?.activeTenant) return <LoadingState label="Loading your business…" />;
  const perms = new Set(me.activeTenant.permissions);
  const visible = NAV.filter(
    (n) => !n.permission || [n.permission].flat().some((p) => perms.has(p)),
  );

  const logout = async () => {
    await api.post('/auth/logout', {}, { tenantScoped: false }).catch(() => undefined);
    clear();
    queryClient.clear();
    router.replace('/login');
  };

  return (
    <div className="flex min-h-screen print:block print:min-h-0">
      <aside className="hidden w-60 shrink-0 border-r border-slate-200 bg-white md:block print:hidden">
        <div className="border-b border-slate-200 px-5 py-4">
          <p className="text-sm font-bold">Zylvexa Commerce</p>
          <p className="truncate text-xs text-slate-500">{me.activeTenant.name}</p>
        </div>
        <nav aria-label="Main" className="space-y-0.5 p-3">
          {visible.map((item) =>
            item.href ? (
              <Link
                key={item.label}
                href={item.href}
                aria-current={pathname.startsWith(item.href) ? 'page' : undefined}
                className={cn(
                  'block rounded-md px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100',
                  pathname.startsWith(item.href) && 'bg-slate-900 text-white hover:bg-slate-900',
                )}
              >
                {item.label}
              </Link>
            ) : (
              <span
                key={item.label}
                className="flex items-center justify-between px-3 py-1.5 text-sm text-slate-400"
                aria-disabled="true"
              >
                {item.label}
                <Badge className="text-[10px]">Phase {item.phase}</Badge>
              </span>
            ),
          )}
        </nav>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-6 py-3 print:hidden">
          <label className="flex items-center gap-2 text-sm">
            <span className="text-slate-500">Business</span>
            <Select
              className="w-56"
              value={tenantId ?? ''}
              onChange={(e) => {
                if (e.target.value === '__new') return router.push('/select-business');
                setTenantId(e.target.value);
                queryClient.invalidateQueries();
              }}
            >
              {me.tenants.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
              <option value="__new">+ Create or switch…</option>
            </Select>
          </label>
          <div className="flex items-center gap-3 text-sm">
            {!me.user.emailVerified ? <Badge variant="warning">Email not verified</Badge> : null}
            <span className="hidden text-slate-600 sm:inline">{me.user.name}</span>
            <Button size="sm" variant="outline" onClick={logout}>
              Log out
            </Button>
          </div>
        </header>
        <main className="flex-1 p-6 print:p-0">{children}</main>
      </div>
    </div>
  );
}
