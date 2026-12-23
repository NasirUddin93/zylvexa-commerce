import { Module } from '@nestjs/common';
import { CartModule } from '../cart/cart.module';
import { CustomersModule } from '../customers/customers.module';
import { InventoryModule } from '../inventory/inventory.module';
import { CheckoutService } from './checkout.service';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { StorefrontOrdersController } from './storefront-orders.controller';

@Module({
  imports: [CustomersModule, CartModule, InventoryModule],
  controllers: [OrdersController, StorefrontOrdersController],
  providers: [CheckoutService, OrdersService],
})
export class OrdersModule {}
