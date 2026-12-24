import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { PERMISSIONS, STOREFRONT_HOST_HEADER } from '@zylvexa/contracts';
import { type CustomerContext } from '../../common/context/customer-context';
import { type TenantContext } from '../../common/context/tenant-context';
import { CurrentTenant, Public, RequirePermissions } from '../../common/decorators/auth.decorators';
import { CurrentCustomer, CustomerRoute } from '../../common/decorators/customer.decorators';
import { Idempotent, ResponseMessage } from '../../common/decorators/http.decorators';
import { AppException } from '../../common/errors/app.exception';
import { ProviderUnavailableError } from '../../common/errors/provider-unavailable.error';
import { CreateRefundDto, ResolveRefundDto } from './dto/payment.dto';
import { PaymentsService } from './payments.service';
import { RefundsService } from './refunds.service';

/** Paying one's own order. Safe to repeat, so no idempotency key is needed. */
@ApiTags('Storefront orders')
@CustomerRoute()
@Controller('storefront/orders/:id')
export class StorefrontPaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  /** The customer guard has already matched the host with a store. */
  @Post('pay')
  @HttpCode(HttpStatus.OK)
  pay(
    @CurrentCustomer() customer: CustomerContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers(STOREFRONT_HOST_HEADER) host: string,
  ) {
    return this.payments.start(customer, id, host.trim().toLowerCase());
  }

  @Post('payment-check')
  @HttpCode(HttpStatus.OK)
  check(@CurrentCustomer() customer: CustomerContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.payments.refreshOwn(customer, id);
  }
}

@ApiTags('Orders')
@Controller('orders/:id')
export class OrderPaymentsController {
  constructor(
    private readonly payments: PaymentsService,
    private readonly refunds: RefundsService,
  ) {}

  @Post('payment-check')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.ORDERS_MANAGE)
  @ResponseMessage('Payment checked')
  check(@CurrentTenant() ctx: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.payments.refresh(ctx, id);
  }

  @Post('refunds')
  @Idempotent()
  @RequirePermissions(PERMISSIONS.ORDERS_READ, PERMISSIONS.ORDERS_REFUND)
  @ResponseMessage('Refund recorded')
  refund(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateRefundDto,
  ) {
    return this.refunds.create(ctx, id, dto);
  }

  @Post('refunds/:refundId/resolve')
  @HttpCode(HttpStatus.OK)
  @Idempotent()
  @RequirePermissions(PERMISSIONS.ORDERS_READ, PERMISSIONS.ORDERS_REFUND)
  @ResponseMessage('Refund updated')
  resolve(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('refundId', ParseUUIDPipe) refundId: string,
    @Body() dto: ResolveRefundDto,
  ) {
    return this.refunds.resolve(ctx, id, refundId, dto);
  }
}

/** Messages from payment providers. They are public, so nothing in them is trusted. */
@ApiTags('Webhooks')
@Public()
@Controller('webhooks/payments')
export class PaymentWebhooksController {
  constructor(private readonly payments: PaymentsService) {}

  /** All stores share the few addresses that the provider sends from, hence the higher limit. */
  @Post('sslcommerz')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 1_000, ttl: 60_000 } })
  async sslcommerz(@Body() body: Record<string, unknown>) {
    try {
      await this.payments.handleCallback(body ?? {});
    } catch (err) {
      if (!(err instanceof ProviderUnavailableError)) throw err;
      // An error makes the provider send the message again. The worker also asks later.
      throw new AppException(
        'PAYMENT_UNAVAILABLE',
        'Not processed yet',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    return { received: true };
  }
}
