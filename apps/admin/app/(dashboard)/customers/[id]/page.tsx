'use client';

import { useQuery } from '@tanstack/react-query';
import { type CustomerDto, PERMISSIONS } from '@zylvexa/contracts';
import { Card, CardContent, ErrorState, LoadingState } from '@zylvexa/ui';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Detail } from '@/components/detail';
import { PageHeader } from '@/components/page-header';
import { CustomerAccess } from '@/features/customers/customer-access';
import { CustomerStatusBadge } from '@/features/customers/customer-list';
import { OrderList } from '@/features/orders/order-list';
import { useCan } from '@/hooks/use-me';
import { api, errorMessage } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';

export default function CustomerPage() {
  const { id } = useParams<{ id: string }>();
  const can = useCan();
  const query = useQuery({
    queryKey: ['customers', 'customer', id],
    queryFn: () => api.get<CustomerDto>(`/customers/${id}`),
  });

  if (query.isLoading) return <LoadingState />;
  if (!query.data) {
    return (
      <div className="space-y-4">
        <ErrorState message={errorMessage(query.error)} />
        <Link className="text-sm underline" href="/customers">
          Back to customers
        </Link>
      </div>
    );
  }
  const customer = query.data;

  return (
    <>
      <Link className="text-sm text-slate-500 hover:underline" href="/customers">
        ← Customers
      </Link>
      <PageHeader title={customer.name} />
      {can(PERMISSIONS.CUSTOMERS_MANAGE) ? <CustomerAccess customer={customer} /> : null}
      <Card className="mb-6">
        <CardContent className="pt-5">
          <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <Detail label="Status">
              <CustomerStatusBadge status={customer.status} />
            </Detail>
            <Detail label="Email">
              <span className="break-words">{customer.email}</span>
            </Detail>
            <Detail label="Phone">{customer.phone ?? '—'}</Detail>
            <Detail label="Joined">{formatDateTime(customer.createdAt)}</Detail>
          </dl>
        </CardContent>
      </Card>
      {can(PERMISSIONS.ORDERS_READ) ? (
        <>
          <h2 className="mb-3 text-lg font-semibold">Orders</h2>
          <OrderList customerId={customer.id} />
        </>
      ) : null}
    </>
  );
}
