import { Module } from '@nestjs/common';
import { PaymentAccountsModule } from '../payments/payment-accounts.module';
import { WarehousesModule } from '../warehouses/warehouses.module';
import { OnlineStoreController } from './online-store.controller';
import { OnlineStoreService } from './online-store.service';
import { StorefrontController } from './storefront.controller';
import { StorefrontService } from './storefront.service';

@Module({
  imports: [WarehousesModule, PaymentAccountsModule],
  controllers: [StorefrontController, OnlineStoreController],
  providers: [StorefrontService, OnlineStoreService],
  exports: [StorefrontService, OnlineStoreService],
})
export class StorefrontModule {}
