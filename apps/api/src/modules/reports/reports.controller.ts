import { Controller, Get, Query, type StreamableFile } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  type CustomerSalesRowDto,
  type PaymentReportDto,
  PERMISSIONS,
  type ProductSalesRowDto,
  type SalesReportDto,
  type StockMovementRowDto,
  type StockValueRowDto,
} from '@zylvexa/contracts';
import { type TenantContext } from '../../common/context/tenant-context';
import { CurrentTenant, RequirePermissions } from '../../common/decorators/auth.decorators';
import { AuditService } from '../audit-logs/audit.service';
import { type CsvColumn, csvFile, toCsv } from './csv';
import {
  PeriodReportDto,
  ProductReportQueryDto,
  SalesReportQueryDto,
  StockReportQueryDto,
} from './dto/report.dto';
import { ALL_ROWS } from './paging';
import { SalesReportsService } from './sales-reports.service';
import { StockReportsService } from './stock-reports.service';

const SALES_COLUMNS: CsvColumn<SalesReportDto['rows'][number]>[] = [
  ['Currency', (r) => r.currency],
  ['Sales', (r) => r.saleCount],
  ['Units', (r) => r.quantity],
  ['Gross sales', (r) => r.gross],
  ['Discounts', (r) => r.discounts],
  ['Returns', (r) => r.returns],
  ['Delivery fees', (r) => r.deliveryFees],
  ['Other refunds', (r) => r.refunds],
  ['Revenue', (r) => r.revenue],
  ['Cost of goods', (r) => r.cost],
  ['Gross profit', (r) => r.profit],
  ['Tax', (r) => r.tax],
];
const PRODUCT_COLUMNS: CsvColumn<ProductSalesRowDto>[] = [
  ['SKU', (r) => r.sku],
  ['Product', (r) => r.name],
  ['Currency', (r) => r.currency],
  ['Units', (r) => r.quantity],
  ['Revenue', (r) => r.revenue],
  ['Cost of goods', (r) => r.cost],
  ['Gross profit', (r) => r.profit],
];
const CUSTOMER_COLUMNS: CsvColumn<CustomerSalesRowDto>[] = [
  ['Customer', (r) => r.name],
  ['Email', (r) => r.email],
  ['Currency', (r) => r.currency],
  ['Orders', (r) => r.orderCount],
  ['Units', (r) => r.quantity],
  ['Revenue', (r) => r.revenue],
  ['Last order', (r) => r.lastOrderAt],
];
const PAYMENT_COLUMNS: CsvColumn<PaymentReportDto['rows'][number]>[] = [
  ['Channel', (r) => r.channel],
  ['Method', (r) => r.method],
  ['Currency', (r) => r.currency],
  ['Payments', (r) => r.paymentCount],
  ['Received', (r) => r.received],
  ['Refunds', (r) => r.refundCount],
  ['Refunded', (r) => r.refunded],
  ['Net', (r) => r.net],
];
const VALUE_COLUMNS: CsvColumn<StockValueRowDto>[] = [
  ['SKU', (r) => r.sku],
  ['Product', (r) => r.name],
  ['Currency', (r) => r.currency],
  ['Units', (r) => r.units],
  ['Unit cost', (r) => r.unitCost],
  ['Value at cost', (r) => r.cost],
  ['Value at selling price', (r) => r.retail],
];
const MOVEMENT_COLUMNS: CsvColumn<StockMovementRowDto>[] = [
  ['SKU', (r) => r.sku],
  ['Product', (r) => r.name],
  ['Opening', (r) => r.opening],
  ['Received', (r) => r.received],
  ['Sold', (r) => r.sold],
  ['Returned', (r) => r.returned],
  ['Adjusted', (r) => r.adjusted],
  ['Transferred', (r) => r.transferred],
  ['Closing', (r) => r.closing],
];

@ApiTags('Reports')
@RequirePermissions(PERMISSIONS.REPORTS_VIEW)
@Controller('reports')
export class ReportsController {
  constructor(
    private readonly sales: SalesReportsService,
    private readonly stock: StockReportsService,
    private readonly audit: AuditService,
  ) {}

  @Get('sales')
  async salesReport(@CurrentTenant() ctx: TenantContext, @Query() q: SalesReportQueryDto) {
    const report = await this.sales.sales(ctx, q);
    if (q.format !== 'csv') return report;
    const title = { day: 'Day', month: 'Month', branch: 'Branch', channel: 'Channel' }[q.groupBy];
    return this.file(
      ctx,
      `sales-by-${q.groupBy}`,
      q,
      [[title, (r) => r.label], ...SALES_COLUMNS],
      report.rows,
    );
  }

  @Get('products')
  async products(@CurrentTenant() ctx: TenantContext, @Query() q: ProductReportQueryDto) {
    if (q.format !== 'csv') return this.sales.products(ctx, q);
    const { items } = await this.sales.products(ctx, q, ALL_ROWS);
    return this.file(ctx, 'products', q, PRODUCT_COLUMNS, items);
  }

  @Get('customers')
  @RequirePermissions(PERMISSIONS.REPORTS_VIEW, PERMISSIONS.CUSTOMERS_READ)
  async customers(@CurrentTenant() ctx: TenantContext, @Query() q: PeriodReportDto) {
    if (q.format !== 'csv') return this.sales.customers(ctx, q);
    const { items } = await this.sales.customers(ctx, q, ALL_ROWS);
    return this.file(ctx, 'customers', q, CUSTOMER_COLUMNS, items);
  }

  @Get('payments')
  async payments(@CurrentTenant() ctx: TenantContext, @Query() q: PeriodReportDto) {
    const report = await this.sales.payments(ctx, q);
    if (q.format !== 'csv') return report;
    return this.file(ctx, 'payments', q, PAYMENT_COLUMNS, report.rows);
  }

  @Get('stock-value')
  stockValue(@CurrentTenant() ctx: TenantContext, @Query() q: StockReportQueryDto) {
    return this.stock.value(ctx, q);
  }

  @Get('stock-value/products')
  async stockValueByProduct(@CurrentTenant() ctx: TenantContext, @Query() q: StockReportQueryDto) {
    if (q.format !== 'csv') return this.stock.valueByProduct(ctx, q);
    const { items } = await this.stock.valueByProduct(ctx, q, ALL_ROWS);
    return this.file(ctx, 'stock-value', q, VALUE_COLUMNS, items);
  }

  @Get('stock-movements')
  async stockMovements(@CurrentTenant() ctx: TenantContext, @Query() q: PeriodReportDto) {
    if (q.format !== 'csv') return this.stock.movements(ctx, q);
    const { items } = await this.stock.movements(ctx, q, ALL_ROWS);
    return this.file(ctx, 'stock-movements', q, MOVEMENT_COLUMNS, items);
  }

  /** Data that leaves the system is recorded in the audit log. */
  private async file<T>(
    ctx: TenantContext,
    name: string,
    q: { warehouseId?: string; from?: string; to?: string },
    columns: CsvColumn<T>[],
    rows: T[],
  ): Promise<StreamableFile> {
    const { from, to, warehouseId } = q;
    await this.audit.record({
      action: 'report.exported',
      entityType: 'report',
      tenantId: ctx.tenantId,
      metadata: { report: name, from, to, warehouseId, rows: rows.length },
    });
    return csvFile([name, from, to].filter(Boolean).join('-'), toCsv(columns, rows));
  }
}
