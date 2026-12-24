import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { PERMISSIONS } from '@zylvexa/contracts';
import { type TenantContext } from '../../common/context/tenant-context';
import {
  CurrentTenant,
  Public,
  RequirePermissions,
  WorksWithoutSubscription,
} from '../../common/decorators/auth.decorators';
import { ResponseMessage } from '../../common/decorators/http.decorators';
import { AppException } from '../../common/errors/app.exception';
import { ProviderUnavailableError } from '../../common/errors/provider-unavailable.error';
import { BillingDetailsInputDto, ChoosePlanDto } from './dto/subscription.dto';
import { SubscriptionPaymentsService } from './subscription-payments.service';
import { SubscriptionsService } from './subscriptions.service';

/** Every action is safe to repeat, so none needs an idempotency key. */
@ApiTags('Subscription')
@RequirePermissions(PERMISSIONS.SUBSCRIPTION_MANAGE)
@WorksWithoutSubscription()
@Controller('subscription')
export class SubscriptionsController {
  constructor(
    private readonly subscriptions: SubscriptionsService,
    private readonly payments: SubscriptionPaymentsService,
  ) {}

  @Get()
  get(@CurrentTenant() ctx: TenantContext) {
    return this.subscriptions.get(ctx);
  }

  @Post('plan')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Plan chosen')
  choose(@CurrentTenant() ctx: TenantContext, @Body() dto: ChoosePlanDto) {
    return this.subscriptions.choose(ctx, dto);
  }

  @Post('cancel')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Subscription cancelled')
  cancel(@CurrentTenant() ctx: TenantContext) {
    return this.subscriptions.cancel(ctx);
  }

  @Post('resume')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Subscription continues')
  resume(@CurrentTenant() ctx: TenantContext) {
    return this.subscriptions.resume(ctx);
  }

  @Put('billing-details')
  @ResponseMessage('Billing details saved')
  billingDetails(@CurrentTenant() ctx: TenantContext, @Body() dto: BillingDetailsInputDto) {
    return this.subscriptions.updateBillingDetails(ctx, dto);
  }

  @Post('payment-check')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Payment checked')
  check(@CurrentTenant() ctx: TenantContext) {
    return this.subscriptions.checkPayment(ctx);
  }

  @Get('invoices')
  invoices(@CurrentTenant() ctx: TenantContext) {
    return this.subscriptions.invoices(ctx);
  }

  @Get('invoices/:id')
  invoice(@CurrentTenant() ctx: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.subscriptions.getInvoice(ctx, id);
  }

  @Post('invoices/:id/pay')
  @HttpCode(HttpStatus.OK)
  pay(@CurrentTenant() ctx: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.payments.start(ctx, id);
  }
}

/** Messages about payments to the platform. Public, so nothing in them is trusted. */
@ApiTags('Webhooks')
@Public()
@Controller('webhooks/subscriptions')
export class SubscriptionWebhooksController {
  constructor(private readonly payments: SubscriptionPaymentsService) {}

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
