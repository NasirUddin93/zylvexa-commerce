'use client';

import { useRouter } from 'next/navigation';
import { PageHeader } from '@/components/page-header';
import { TransferForm } from '@/features/inventory/transfer-form';

export default function NewTransferPage() {
  const router = useRouter();
  return (
    <>
      <PageHeader title="New transfer" description="Move stock from one warehouse to another" />
      <TransferForm
        onSaved={(t) => router.replace(`/inventory/transfers/${t.id}`)}
        onCancel={() => router.push('/inventory?tab=transfers')}
      />
    </>
  );
}
