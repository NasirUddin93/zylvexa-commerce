'use client';

import { useQueryClient } from '@tanstack/react-query';
import { PERMISSIONS, type PermissionKey } from '@zylvexa/contracts';
import { Badge, Button, cn, LoadingState, Select } from '@zylvexa/ui';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';
import { SubscriptionBanner } from '@/components/subscription-banner';
import { useMe } from '@/hooks/use-me';
import { api } from '@/lib/api-client';
import { useAuthStore } from '@/lib/auth-store';

interface NavItem {
  label: string;
  href: string;
  /** Shown to people who have any of these. */
  permission?: PermissionKey | PermissionKey[];
}

const NAV: NavItem[] = [
  { label: 'Overview', href: '/dashboard' },
  {
    label: 'POS',
    href: '/pos',
    permission: [PERMISSIONS.POS_SELL, PERMISSIONS.REPORTS_VIEW],
  },
  { label: 'Orders', href: '/orders', permission: PERMISSIONS.ORDERS_READ },
  { label: 'Shipments', href: '/shipments', permission: PERMISSIONS.ORDERS_READ },
  { label: 'Returns', href: '/returns', permission: PERMISSIONS.ORDERS_READ },
  { label: 'Customers', href: '/customers', permission: PERMISSIONS.CUSTOMERS_READ },
  { label: 'Products', href: '/products', permission: PERMISSIONS.PRODUCTS_READ },
  { label: 'Categories & brands', href: '/categories', permission: PERMISSIONS.PRODUCTS_READ },
  { label: 'Inventory', href: '/inventory', permission: PERMISSIONS.INVENTORY_READ },
  { label: 'Warehouses', href: '/warehouses', permission: PERMISSIONS.WAREHOUSES_READ },
  { label: 'Branches', href: '/branches', permission: PERMISSIONS.BRANCHES_READ },
  { label: 'Purchases', href: '/purchases', permission: PERMISSIONS.PURCHASES_READ },
  { label: 'Suppliers', href: '/suppliers', permission: PERMISSIONS.PURCHASES_READ },
  { label: 'Reports', href: '/reports', permission: PERMISSIONS.REPORTS_VIEW },
  { label: 'Employees', href: '/employees', permission: PERMISSIONS.MEMBERS_READ },
  { label: 'Roles & Permissions', href: '/roles', permission: PERMISSIONS.ROLES_READ },
  { label: 'Audit log', href: '/audit-logs', permission: PERMISSIONS.AUDIT_READ },
  { label: 'Settings', href: '/settings' },
  { label: 'Subscription', href: '/subscription', permission: PERMISSIONS.SUBSCRIPTION_MANAGE },
];

export function DashboardShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const { tenantId, setTenantId, clear } = useAuthStore();
  const { data: me, isLoading } = useMe();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (isLoading || !me) return;
    // Links in emails say which business they are about.
    const url = new URL(window.location.href);
    const wanted = url.searchParams.get('business');
    if (wanted) {
      url.searchParams.delete('business');
      window.history.replaceState(null, '', url);
      if (wanted !== tenantId && me.tenants.some((t) => t.id === wanted)) {
        setTenantId(wanted);
        void queryClient.invalidateQueries();
        return;
      }
    }
    // No (or no longer valid) business selection → choose one.
    if (!tenantId || !me.activeTenant) {
      if (me.tenants.length === 1) setTenantId(me.tenants[0].id);
      else router.replace('/select-business');
    }
  }, [isLoading, me, tenantId, setTenantId, router, queryClient]);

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

  const nav = (
    <nav aria-label="Main" className="space-y-0.5 p-3">
      {visible.map((item) => (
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
      ))}
    </nav>
  );

  return (
    <div className="flex min-h-screen print:block print:min-h-0">
      <aside className="hidden w-60 shrink-0 border-r border-slate-200 bg-white md:block print:hidden">
        <div className="border-b border-slate-200 px-5 py-4">
          <p className="text-sm font-bold">Zylvexa Commerce</p>
          <p className="truncate text-xs text-slate-500">{me.activeTenant.name}</p>
        </div>
        {nav}
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 md:px-6 print:hidden">
          <Button
            size="sm"
            variant="outline"
            className="md:hidden"
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            onClick={() => setMenuOpen(!menuOpen)}
          >
            Menu
          </Button>
          <label className="flex min-w-0 items-center gap-2 text-sm">
            <span className="hidden text-slate-500 sm:inline">Business</span>
            <Select
              aria-label="Business"
              className="w-full sm:w-56"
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
          <div className="flex shrink-0 items-center gap-3 text-sm">
            {!me.user.emailVerified ? (
              <Badge variant="warning" className="hidden sm:inline-flex">
                Email not verified
              </Badge>
            ) : null}
            <span className="hidden text-slate-600 sm:inline">{me.user.name}</span>
            <Button size="sm" variant="outline" onClick={logout}>
              Log out
            </Button>
          </div>
        </header>
        {menuOpen ? (
          <div
            id="mobile-menu"
            className="border-b border-slate-200 bg-white md:hidden print:hidden"
            // Also closes when the link leads to the page that is already open.
            onClick={(e) => (e.target as Element).closest('a') && setMenuOpen(false)}
          >
            {nav}
          </div>
        ) : null}
        <SubscriptionBanner tenant={me.activeTenant} />
        <main className="flex-1 p-4 md:p-6 print:p-0">{children}</main>
      </div>
    </div>
  );
}
