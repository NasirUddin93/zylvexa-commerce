import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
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
import { Idempotent, ResponseMessage } from '../../common/decorators/http.decorators';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { StorefrontService } from '../storefront/storefront.service';
import { CheckoutService } from './checkout.service';
import { CheckoutDto, TrackOrderDto } from './dto/order.dto';
import { OrdersService } from './orders.service';

/** Checkout and a customer's own orders. */
@ApiTags('Storefront orders')
@Controller('storefront')
export class StorefrontOrdersController {
  constructor(
    private readonly storefront: StorefrontService,
    private readonly checkouts: CheckoutService,
    private readonly orders: OrdersService,
  ) {}

  @Post('checkout')
  @CustomerRoute()
  @Idempotent()
  @ResponseMessage('Order placed')
  checkout(@CurrentCustomer() customer: CustomerContext, @Body() dto: CheckoutDto) {
    return this.checkouts.place(customer, dto);
  }

  /** POST keeps the phone number out of URLs and access logs. */
  @Post('orders/track')
  @Public()
  @StorefrontHostHeader()
  @AuthThrottle()
  @HttpCode(HttpStatus.OK)
  async track(
    @Headers(STOREFRONT_HOST_HEADER) host: string | undefined,
    @Body() dto: TrackOrderDto,
  ) {
    const { id } = await this.storefront.resolveTenant(host);
    return this.orders.track(id, dto);
  }

  @Get('orders')
  @CustomerRoute()
  list(@CurrentCustomer() customer: CustomerContext, @Query() q: PaginationQueryDto) {
    return this.orders.listOwn(customer, q);
  }

  @Get('orders/:id')
  @CustomerRoute()
  get(@CurrentCustomer() customer: CustomerContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.getOwn(customer, id);
  }

  @Post('orders/:id/cancel')
  @CustomerRoute()
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Order cancelled')
  cancel(@CurrentCustomer() customer: CustomerContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.cancelOwn(customer, id);
  }
}
