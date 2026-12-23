'use client';

import { PERMISSIONS } from '@zylvexa/contracts';
import { Button, buttonVariants } from '@zylvexa/ui';
import Link from 'next/link';
import { useState } from 'react';
import { PageHeader } from '@/components/page-header';
import { OrderList, ReceiptList, ReturnList } from '@/features/purchases/purchase-lists';
import { PurchaseReport } from '@/features/purchases/purchase-report';
import { SupplierPayments } from '@/features/purchases/supplier-payments';
import { useCan } from '@/hooks/use-me';

const TABS = [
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
  const [active, setActive] = useState('orders');
  const tabs = TABS.filter((t) => !t.permission || can(t.permission));
  const { Content } = tabs.find((t) => t.key === active) ?? tabs[0];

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
      <div className="mb-3 flex flex-wrap gap-2" role="tablist">
        {tabs.map((t) => (
          <Button
            key={t.key}
            role="tab"
            aria-selected={active === t.key}
            size="sm"
            variant={active === t.key ? 'default' : 'outline'}
            onClick={() => setActive(t.key)}
          >
            {t.label}
          </Button>
        ))}
      </div>
      <Content />
    </>
  );
}
