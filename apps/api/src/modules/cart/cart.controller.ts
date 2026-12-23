import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { type CustomerContext } from '../../common/context/customer-context';
import { CurrentCustomer, CustomerRoute } from '../../common/decorators/customer.decorators';
import { CartService } from './cart.service';
import { MergeCartDto, SetCartItemDto } from './dto/cart.dto';

/** Every route returns the whole cart, freshly priced. All of them are safe to repeat. */
@ApiTags('Storefront cart')
@CustomerRoute()
@Controller('storefront/cart')
export class CartController {
  constructor(private readonly cart: CartService) {}

  @Get()
  get(@CurrentCustomer() customer: CustomerContext) {
    return this.cart.get(customer);
  }

  @Put('items/:variantId')
  setItem(
    @CurrentCustomer() customer: CustomerContext,
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @Body() dto: SetCartItemDto,
  ) {
    return this.cart.setItem(customer, variantId, dto.quantity);
  }

  @Delete('items/:variantId')
  removeItem(
    @CurrentCustomer() customer: CustomerContext,
    @Param('variantId', ParseUUIDPipe) variantId: string,
  ) {
    return this.cart.remove(customer, variantId);
  }

  @Delete()
  clear(@CurrentCustomer() customer: CustomerContext) {
    return this.cart.remove(customer);
  }

  @Post('merge')
  @HttpCode(HttpStatus.OK)
  merge(@CurrentCustomer() customer: CustomerContext, @Body() dto: MergeCartDto) {
    return this.cart.merge(customer, dto);
  }
}
