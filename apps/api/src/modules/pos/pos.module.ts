import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module';
import { PosProductsService } from './pos-products.service';
import { PosReportsService } from './pos-reports.service';
import { PosReturnsService } from './pos-returns.service';
import { PosSalesService } from './pos-sales.service';
import { PosSessionsService } from './pos-sessions.service';
import { PosTerminalsService } from './pos-terminals.service';
import { PosController } from './pos.controller';

@Module({
  imports: [InventoryModule],
  controllers: [PosController],
  providers: [
    PosTerminalsService,
    PosSessionsService,
    PosSalesService,
    PosReturnsService,
    PosProductsService,
    PosReportsService,
  ],
})
export class PosModule {}
