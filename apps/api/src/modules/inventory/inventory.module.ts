import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { WarehousesModule } from '../warehouses/warehouses.module';
import { AdjustmentsService } from './adjustments.service';
import { InventoryAccessService } from './inventory-access.service';
import { InventoryController } from './inventory.controller';
import { InventoryQueryService } from './inventory-query.service';
import { ReservationsService } from './reservations.service';
import { StockLedgerService } from './stock-ledger.service';
import { TransfersService } from './transfers.service';

@Module({
  imports: [CatalogModule, WarehousesModule],
  controllers: [InventoryController],
  providers: [
    StockLedgerService,
    InventoryAccessService,
    InventoryQueryService,
    AdjustmentsService,
    TransfersService,
    ReservationsService,
  ],
  exports: [StockLedgerService, ReservationsService, InventoryAccessService],
})
export class InventoryModule {}
