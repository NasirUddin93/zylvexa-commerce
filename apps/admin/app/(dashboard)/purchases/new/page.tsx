'use client';

import { useRouter } from 'next/navigation';
import { PageHeader } from '@/components/page-header';
import { PurchaseOrderForm } from '@/features/purchases/order-form';

export default function NewPurchaseOrderPage() {
  const router = useRouter();
  return (
    <>
      <PageHeader
        title="New purchase order"
        description="Saved as a draft. Stock changes only when goods are received."
      />
      <PurchaseOrderForm
        onSaved={(o) => router.replace(`/purchases/${o.id}`)}
        onCancel={() => router.push('/purchases')}
      />
    </>
  );
}
