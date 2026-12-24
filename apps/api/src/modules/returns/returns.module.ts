import { Module } from '@nestjs/common';
import { CustomersModule } from '../customers/customers.module';
import { InventoryModule } from '../inventory/inventory.module';
import { OrdersModule } from '../orders/orders.module';
import { StorefrontModule } from '../storefront/storefront.module';
import {
  OrderReturnsController,
  ReturnsController,
  StorefrontReturnsController,
} from './returns.controller';
import { ReturnsService } from './returns.service';

/** Goods of online orders that come back. */
@Module({
  imports: [CustomersModule, OrdersModule, InventoryModule, StorefrontModule],
  controllers: [ReturnsController, OrderReturnsController, StorefrontReturnsController],
  providers: [ReturnsService],
})
export class ReturnsModule {}
