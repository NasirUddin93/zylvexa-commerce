import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module';
import { SuppliersModule } from '../suppliers/suppliers.module';
import { GoodsReceiptsService } from './goods-receipts.service';
import { PurchaseOrdersService } from './purchase-orders.service';
import { PurchaseReportsService } from './purchase-reports.service';
import { PurchaseOrdersController, PurchasingDocumentsController } from './purchases.controller';
import { SupplierPaymentsController } from './supplier-payments.controller';
import { SupplierPaymentsService } from './supplier-payments.service';
import { SupplierReturnsService } from './supplier-returns.service';

@Module({
  imports: [InventoryModule, SuppliersModule],
  controllers: [
    PurchaseOrdersController,
    PurchasingDocumentsController,
    SupplierPaymentsController,
  ],
  providers: [
    PurchaseOrdersService,
    GoodsReceiptsService,
    SupplierReturnsService,
    SupplierPaymentsService,
    PurchaseReportsService,
  ],
})
export class PurchasesModule {}
