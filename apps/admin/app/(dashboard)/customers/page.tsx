import { PageHeader } from '@/components/page-header';
import { CustomerList } from '@/features/customers/customer-list';

export default function CustomersPage() {
  return (
    <>
      <PageHeader title="Customers" description="People with an account at your online store" />
      <CustomerList />
    </>
  );
}
