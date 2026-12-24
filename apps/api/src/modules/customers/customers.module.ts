import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { StorefrontModule } from '../storefront/storefront.module';
import { CustomerAccountsService } from './customer-accounts.service';
import { CustomerAddressesService } from './customer-addresses.service';
import { CustomerPasswordResetsService } from './customer-password-resets.service';
import { CustomerSessionsService } from './customer-sessions.service';
import { CustomersController } from './customers.controller';
import { CustomersService } from './customers.service';
import {
  StorefrontAccountController,
  StorefrontAuthController,
} from './storefront-account.controller';

/** Exports what CustomerAuthGuard needs, so importing this module enables @CustomerRoute(). */
@Module({
  imports: [AuthModule, StorefrontModule],
  controllers: [CustomersController, StorefrontAuthController, StorefrontAccountController],
  providers: [
    CustomersService,
    CustomerAccountsService,
    CustomerAddressesService,
    CustomerSessionsService,
    CustomerPasswordResetsService,
  ],
  exports: [CustomerSessionsService, StorefrontModule],
})
export class CustomersModule {}
