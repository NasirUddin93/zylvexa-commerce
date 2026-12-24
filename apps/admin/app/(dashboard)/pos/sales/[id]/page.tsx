'use client';

import { Button, buttonVariants } from '@zylvexa/ui';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { PageHeader } from '@/components/page-header';
import { Receipt } from '@/features/pos/receipt';
import { SaleReturns } from '@/features/pos/sale-returns';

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
      <div className="flex flex-wrap items-start gap-6">
        <Receipt saleId={id} />
        <div className="min-w-0 max-w-2xl flex-1 basis-80 print:hidden">
          <SaleReturns saleId={id} />
        </div>
      </div>
    </>
  );
}
