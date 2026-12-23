'use client';

import { Button, buttonVariants } from '@zylvexa/ui';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { PageHeader } from '@/components/page-header';
import { Receipt } from '@/features/pos/receipt';

export default function PosSalePage() {
  const { id } = useParams<{ id: string }>();
  return (
    <>
      <PageHeader
        title="Receipt"
        actions={
          <>
            <Link className={buttonVariants({ variant: 'outline' })} href="/pos">
              Back to POS
            </Link>
            <Button onClick={() => window.print()}>Print</Button>
          </>
        }
      />
      <Receipt saleId={id} />
    </>
  );
}
