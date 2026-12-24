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
import { type CustomerContext } from '../../common/context/customer-context';
import { type TenantContext } from '../../common/context/tenant-context';
import { CurrentTenant, RequirePermissions } from '../../common/decorators/auth.decorators';
import { CurrentCustomer, CustomerRoute } from '../../common/decorators/customer.decorators';
import { Idempotent, ResponseMessage } from '../../common/decorators/http.decorators';
import {
  CreateReturnDto,
  DecideReturnDto,
  ListReturnsDto,
  ReceiveReturnDto,
} from './dto/return.dto';
import { ReturnsService } from './returns.service';

@ApiTags('Returns')
@Controller('returns')
export class ReturnsController {
  constructor(private readonly returns: ReturnsService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.ORDERS_READ)
  list(@CurrentTenant() ctx: TenantContext, @Query() q: ListReturnsDto) {
    return this.returns.list(ctx, q);
  }
}

@ApiTags('Orders')
@RequirePermissions(PERMISSIONS.ORDERS_MANAGE)
@Controller('orders/:id/returns')
export class OrderReturnsController {
  constructor(private readonly returns: ReturnsService) {}

  @Post()
  @Idempotent()
  @ResponseMessage('Return created')
  create(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateReturnDto,
  ) {
    return this.returns.create(ctx, id, dto);
  }

  @Post(':returnId/decision')
  @HttpCode(HttpStatus.OK)
  @Idempotent()
  @ResponseMessage('Return updated')
  decide(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('returnId', ParseUUIDPipe) returnId: string,
    @Body() dto: DecideReturnDto,
  ) {
    return this.returns.decide(ctx, id, returnId, dto);
  }

  @Post(':returnId/receive')
  @HttpCode(HttpStatus.OK)
  @Idempotent()
  @ResponseMessage('Return received')
  receive(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('returnId', ParseUUIDPipe) returnId: string,
    @Body() dto: ReceiveReturnDto,
  ) {
    return this.returns.receive(ctx, id, returnId, dto);
  }

  @Post(':returnId/cancel')
  @HttpCode(HttpStatus.OK)
  @Idempotent()
  @ResponseMessage('Return cancelled')
  cancel(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('returnId', ParseUUIDPipe) returnId: string,
  ) {
    return this.returns.cancel(ctx, id, returnId);
  }
}

@ApiTags('Storefront orders')
@CustomerRoute()
@Controller('storefront/orders/:id/returns')
export class StorefrontReturnsController {
  constructor(private readonly returns: ReturnsService) {}

  @Post()
  @Idempotent()
  @ResponseMessage('Return requested')
  request(
    @CurrentCustomer() customer: CustomerContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateReturnDto,
  ) {
    return this.returns.request(customer, id, dto);
  }
}
