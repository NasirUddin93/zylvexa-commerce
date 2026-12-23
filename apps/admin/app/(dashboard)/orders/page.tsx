import { PageHeader } from '@/components/page-header';
import { OrderList } from '@/features/orders/order-list';

export default function OrdersPage() {
  return (
    <>
      <PageHeader title="Orders" description="Orders customers placed in your online store" />
      <OrderList />
    </>
  );
}
