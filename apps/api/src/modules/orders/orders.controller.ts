import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PERMISSIONS } from '@zylvexa/contracts';
import { type TenantContext } from '../../common/context/tenant-context';
import { CurrentTenant, RequirePermissions } from '../../common/decorators/auth.decorators';
import { Idempotent, ResponseMessage } from '../../common/decorators/http.decorators';
import {
  CancelOrderDto,
  ChangeOrderStatusDto,
  ListOrdersDto,
  RecordOrderPaymentDto,
} from './dto/order.dto';
import { OrdersService } from './orders.service';

/** Orders as staff see them. Only customers place orders. */
@ApiTags('Orders')
@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.ORDERS_READ)
  list(@CurrentTenant() ctx: TenantContext, @Query() q: ListOrdersDto) {
    return this.orders.list(ctx, q);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.ORDERS_READ)
  get(@CurrentTenant() ctx: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.get(ctx, id);
  }

  @Post(':id/status')
  @HttpCode(HttpStatus.OK)
  @Idempotent()
  @RequirePermissions(PERMISSIONS.ORDERS_MANAGE)
  @ResponseMessage('Order updated')
  changeStatus(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangeOrderStatusDto,
  ) {
    return this.orders.changeStatus(ctx, id, dto);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @Idempotent()
  @RequirePermissions(PERMISSIONS.ORDERS_MANAGE)
  @ResponseMessage('Order cancelled')
  cancel(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelOrderDto,
  ) {
    return this.orders.cancel(ctx, id, dto);
  }

  @Post(':id/payments')
  @Idempotent()
  @RequirePermissions(PERMISSIONS.ORDERS_MANAGE)
  @ResponseMessage('Payment recorded')
  recordPayment(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RecordOrderPaymentDto,
  ) {
    return this.orders.recordPayment(ctx, id, dto);
  }
}
