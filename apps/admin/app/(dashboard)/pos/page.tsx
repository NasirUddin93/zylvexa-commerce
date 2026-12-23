'use client';

import { PERMISSIONS } from '@zylvexa/contracts';
import { PageHeader } from '@/components/page-header';
import { type Tab, Tabs } from '@/components/tabs';
import { SaleList, SessionList } from '@/features/pos/pos-lists';
import { PosReport } from '@/features/pos/pos-report';
import { Register } from '@/features/pos/register';
import { Terminals } from '@/features/pos/terminals';

const TABS: Tab[] = [
  { key: 'sell', label: 'Sell', Content: Register, permission: PERMISSIONS.POS_SELL },
  { key: 'sales', label: 'Sales', Content: SaleList, permission: PERMISSIONS.POS_SELL },
  { key: 'sessions', label: 'Sessions', Content: SessionList, permission: PERMISSIONS.POS_SELL },
  { key: 'terminals', label: 'Terminals', Content: Terminals, permission: PERMISSIONS.POS_MANAGE },
  { key: 'report', label: 'Report', Content: PosReport, permission: PERMISSIONS.REPORTS_VIEW },
];

export default function PosPage() {
  return (
    <>
      <PageHeader title="Point of sale" description="Sell at the counter and count the drawer" />
      <Tabs tabs={TABS} />
    </>
  );
}
