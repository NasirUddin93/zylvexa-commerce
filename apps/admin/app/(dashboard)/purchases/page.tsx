'use client';

import { PERMISSIONS } from '@zylvexa/contracts';
import { buttonVariants } from '@zylvexa/ui';
import Link from 'next/link';
import { PageHeader } from '@/components/page-header';
import { type Tab, Tabs } from '@/components/tabs';
import { OrderList, ReceiptList, ReturnList } from '@/features/purchases/purchase-lists';
import { PurchaseReport } from '@/features/purchases/purchase-report';
import { SupplierPayments } from '@/features/purchases/supplier-payments';
import { useCan } from '@/hooks/use-me';

const TABS: Tab[] = [
  { key: 'orders', label: 'Orders', Content: OrderList },
  { key: 'receipts', label: 'Goods received', Content: ReceiptList },
  { key: 'returns', label: 'Returns', Content: ReturnList },
  {
    key: 'payments',
    label: 'Payments',
    Content: SupplierPayments,
    permission: PERMISSIONS.PURCHASES_PAY,
  },
  { key: 'report', label: 'Report', Content: PurchaseReport, permission: PERMISSIONS.REPORTS_VIEW },
];

export default function PurchasesPage() {
  const can = useCan();

  return (
    <>
      <PageHeader
        title="Purchases"
        description="Order stock from suppliers and receive it into a warehouse"
        actions={
          can(PERMISSIONS.PURCHASES_MANAGE) ? (
            <Link className={buttonVariants()} href="/purchases/new">
              New purchase order
            </Link>
          ) : null
        }
      />
      <Tabs tabs={TABS} />
    </>
  );
}
