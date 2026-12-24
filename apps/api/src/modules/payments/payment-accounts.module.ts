import { Module } from '@nestjs/common';
import { PaymentAccountsController } from './payment-accounts.controller';
import { PaymentAccountsService } from './payment-accounts.service';
import { SslcommerzProvider } from './providers/sslcommerz.provider';

/** Merchant accounts and the provider adapter. Knows nothing about orders. */
@Module({
  controllers: [PaymentAccountsController],
  providers: [PaymentAccountsService, SslcommerzProvider],
  exports: [PaymentAccountsService, SslcommerzProvider],
})
export class PaymentAccountsModule {}
