'use client';

import { PERMISSIONS } from '@zylvexa/contracts';
import { PageHeader } from '@/components/page-header';
import { type Tab, Tabs } from '@/components/tabs';
import { PurchaseReport } from '@/features/purchases/purchase-report';
import { ReportFiltersProvider, useReportFilters } from '@/features/reports/report-filters';
import {
  CustomerReport,
  PaymentReport,
  ProductReport,
  ProfitAndLoss,
  SalesReport,
} from '@/features/reports/sales-reports';
import { LowStock, StockMovements, StockValue } from '@/features/reports/stock-reports';

function Purchases() {
  return <PurchaseReport range={useReportFilters().range} />;
}

const permission = PERMISSIONS.REPORTS_VIEW;
const TABS: Tab[] = [
  { key: 'sales', label: 'Sales', Content: SalesReport, permission },
  { key: 'profit', label: 'Profit and loss', Content: ProfitAndLoss, permission },
  { key: 'products', label: 'Best sellers', Content: ProductReport, permission },
  {
    key: 'customers',
    label: 'Customers',
    Content: CustomerReport,
    permission: PERMISSIONS.CUSTOMERS_READ,
  },
  { key: 'payments', label: 'Payments', Content: PaymentReport, permission },
  { key: 'purchases', label: 'Purchases', Content: Purchases, permission },
  { key: 'value', label: 'Stock value', Content: StockValue, permission },
  { key: 'movements', label: 'Stock movements', Content: StockMovements, permission },
  { key: 'low', label: 'Low stock', Content: LowStock, permission: PERMISSIONS.INVENTORY_READ },
];

export default function ReportsPage() {
  return (
    <>
      <PageHeader title="Reports" description="Sales, profit, payments and stock" />
      <ReportFiltersProvider>
        <Tabs tabs={TABS} />
      </ReportFiltersProvider>
    </>
  );
}
