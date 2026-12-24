import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module';
import { ReportScopeService } from './report-scope.service';
import { ReportsController } from './reports.controller';
import { SalesReportsService } from './sales-reports.service';
import { StockReportsService } from './stock-reports.service';

/** Read-only. Purchase and POS register reports belong to their own modules. */
@Module({
  imports: [InventoryModule],
  controllers: [ReportsController],
  providers: [ReportScopeService, SalesReportsService, StockReportsService],
})
export class ReportsModule {}
