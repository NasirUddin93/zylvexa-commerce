import {
  applyDecorators,
  createParamDecorator,
  type ExecutionContext,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader } from '@nestjs/swagger';
import { STOREFRONT_HOST_HEADER } from '@zylvexa/contracts';
import { type CustomerContext } from '../context/customer-context';
import { CustomerAuthGuard } from '../guards/customer-auth.guard';
import { Public } from './auth.decorators';

export const StorefrontHostHeader = () =>
  ApiHeader({
    name: STOREFRONT_HOST_HEADER,
    required: true,
    description: 'Storefront host, e.g. shop-a.zylvexa.com',
  });

/**
 * A route for signed-in customers of a store. It is "public" only to the staff guards; the
 * customer guard takes their place. The module must import CustomersModule.
 */
export const CustomerRoute = () =>
  applyDecorators(Public(), UseGuards(CustomerAuthGuard), ApiBearerAuth(), StorefrontHostHeader());

export const CurrentCustomer = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): CustomerContext => {
    const customer = ctx.switchToHttp().getRequest().customer as CustomerContext | undefined;
    if (!customer) throw new Error('CurrentCustomer used on a route without CustomerRoute');
    return customer;
  },
);
