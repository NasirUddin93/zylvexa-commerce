import { Module } from '@nestjs/common';
import { PaymentAccountsModule } from '../payments/payment-accounts.module';
import { SubscriptionLifecycleService } from './subscription-lifecycle.service';
import { SubscriptionNoticesService } from './subscription-notices.service';
import { SubscriptionPaymentsService } from './subscription-payments.service';
import {
  SubscriptionsController,
  SubscriptionWebhooksController,
} from './subscriptions.controller';
import { SubscriptionsService } from './subscriptions.service';

/** What businesses pay the platform. */
@Module({
  imports: [PaymentAccountsModule],
  controllers: [SubscriptionsController, SubscriptionWebhooksController],
  providers: [
    SubscriptionsService,
    SubscriptionPaymentsService,
    SubscriptionLifecycleService,
    SubscriptionNoticesService,
  ],
  exports: [SubscriptionLifecycleService, SubscriptionPaymentsService],
})
export class SubscriptionsModule {}
