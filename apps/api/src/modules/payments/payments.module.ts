import { Module } from '@nestjs/common';
import { CustomersModule } from '../customers/customers.module';
import { OrdersModule } from '../orders/orders.module';
import { PaymentAccountsModule } from './payment-accounts.module';
import { PaymentReconcilerService } from './payment-reconciler.service';
import {
  OrderPaymentsController,
  PaymentWebhooksController,
  StorefrontPaymentsController,
} from './payments.controller';
import { PaymentsService } from './payments.service';
import { RefundsService } from './refunds.service';

/** Online payments and refunds of orders. */
@Module({
  imports: [CustomersModule, OrdersModule, PaymentAccountsModule],
  controllers: [StorefrontPaymentsController, OrderPaymentsController, PaymentWebhooksController],
  providers: [PaymentsService, RefundsService, PaymentReconcilerService],
  exports: [PaymentReconcilerService],
})
export class PaymentsModule {}
