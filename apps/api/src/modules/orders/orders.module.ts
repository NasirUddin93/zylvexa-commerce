import { Module } from '@nestjs/common';
import { CartModule } from '../cart/cart.module';
import { CustomersModule } from '../customers/customers.module';
import { InventoryModule } from '../inventory/inventory.module';
import { PaymentAccountsModule } from '../payments/payment-accounts.module';
import { StorefrontModule } from '../storefront/storefront.module';
import { CheckoutService } from './checkout.service';
import { OrderWorkflowService } from './order-workflow.service';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { StorefrontOrdersController } from './storefront-orders.controller';

@Module({
  imports: [CustomersModule, CartModule, InventoryModule, PaymentAccountsModule, StorefrontModule],
  controllers: [OrdersController, StorefrontOrdersController],
  providers: [CheckoutService, OrdersService, OrderWorkflowService],
  exports: [OrdersService, OrderWorkflowService],
})
export class OrdersModule {}
