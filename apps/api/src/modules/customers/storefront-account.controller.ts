import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { STOREFRONT_HOST_HEADER } from '@zylvexa/contracts';
import { type CustomerContext } from '../../common/context/customer-context';
import { AuthThrottle, Public } from '../../common/decorators/auth.decorators';
import {
  CurrentCustomer,
  CustomerRoute,
  StorefrontHostHeader,
} from '../../common/decorators/customer.decorators';
import { ResponseMessage } from '../../common/decorators/http.decorators';
import { StorefrontService } from '../storefront/storefront.service';
import { CustomerAccountsService } from './customer-accounts.service';
import { CustomerAddressesService } from './customer-addresses.service';
import {
  AddressInputDto,
  ChangeCustomerPasswordDto,
  ForgotCustomerPasswordDto,
  LoginCustomerDto,
  RegisterCustomerDto,
  ResetCustomerPasswordDto,
  UpdateCustomerProfileDto,
} from './dto/customer.dto';

/** Sign-up and sign-in at a store. */
@ApiTags('Storefront account')
@Controller('storefront/auth')
export class StorefrontAuthController {
  constructor(
    private readonly storefront: StorefrontService,
    private readonly accounts: CustomerAccountsService,
  ) {}

  @Post('register')
  @Public()
  @StorefrontHostHeader()
  @AuthThrottle()
  @ResponseMessage('Account created')
  async register(
    @Headers(STOREFRONT_HOST_HEADER) host: string | undefined,
    @Body() dto: RegisterCustomerDto,
  ) {
    const { id } = await this.storefront.resolveTenant(host);
    return this.accounts.register(id, dto);
  }

  @Post('login')
  @Public()
  @StorefrontHostHeader()
  @AuthThrottle()
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Signed in')
  async login(
    @Headers(STOREFRONT_HOST_HEADER) host: string | undefined,
    @Body() dto: LoginCustomerDto,
  ) {
    const { id } = await this.storefront.resolveTenant(host);
    return this.accounts.login(id, dto);
  }

  @Post('forgot-password')
  @Public()
  @StorefrontHostHeader()
  @AuthThrottle()
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('If this email has an account, a link is on its way')
  async forgotPassword(
    @Headers(STOREFRONT_HOST_HEADER) host: string,
    @Body() dto: ForgotCustomerPasswordDto,
  ) {
    // Only an address of a store gets past this line, so the emailed link cannot lead elsewhere.
    const { id } = await this.storefront.resolveTenant(host);
    return this.accounts.forgotPassword(id, host.trim().toLowerCase(), dto.email);
  }

  @Post('reset-password')
  @Public()
  @StorefrontHostHeader()
  @AuthThrottle()
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Password changed. Sign in with the new password.')
  async resetPassword(
    @Headers(STOREFRONT_HOST_HEADER) host: string | undefined,
    @Body() dto: ResetCustomerPasswordDto,
  ) {
    const { id } = await this.storefront.resolveTenant(host);
    return this.accounts.resetPassword(id, dto);
  }

  @Post('logout')
  @CustomerRoute()
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Signed out')
  logout(@CurrentCustomer() customer: CustomerContext) {
    return this.accounts.logout(customer);
  }
}

@ApiTags('Storefront account')
@CustomerRoute()
@Controller('storefront/account')
export class StorefrontAccountController {
  constructor(
    private readonly accounts: CustomerAccountsService,
    private readonly addresses: CustomerAddressesService,
  ) {}

  @Get()
  profile(@CurrentCustomer() customer: CustomerContext) {
    return this.accounts.profile(customer);
  }

  @Patch()
  @ResponseMessage('Profile updated')
  updateProfile(
    @CurrentCustomer() customer: CustomerContext,
    @Body() dto: UpdateCustomerProfileDto,
  ) {
    return this.accounts.updateProfile(customer, dto);
  }

  @Post('password')
  @AuthThrottle()
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Password changed. Other devices were signed out.')
  changePassword(
    @CurrentCustomer() customer: CustomerContext,
    @Body() dto: ChangeCustomerPasswordDto,
  ) {
    return this.accounts.changePassword(customer, dto);
  }

  @Get('addresses')
  listAddresses(@CurrentCustomer() customer: CustomerContext) {
    return this.addresses.list(customer);
  }

  @Post('addresses')
  @ResponseMessage('Address saved')
  createAddress(@CurrentCustomer() customer: CustomerContext, @Body() dto: AddressInputDto) {
    return this.addresses.create(customer, dto);
  }

  @Put('addresses/:id')
  @ResponseMessage('Address saved')
  replaceAddress(
    @CurrentCustomer() customer: CustomerContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddressInputDto,
  ) {
    return this.addresses.replace(customer, id, dto);
  }

  @Delete('addresses/:id')
  @ResponseMessage('Address removed')
  removeAddress(
    @CurrentCustomer() customer: CustomerContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.addresses.remove(customer, id);
  }
}
