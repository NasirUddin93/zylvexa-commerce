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
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PERMISSIONS } from '@zylvexa/contracts';
import { type TenantContext } from '../../common/context/tenant-context';
import {
  AuthThrottle,
  CurrentTenant,
  RequirePermissions,
} from '../../common/decorators/auth.decorators';
import { Idempotent, ResponseMessage } from '../../common/decorators/http.decorators';
import { CourierAccountsService } from './courier-accounts.service';
import { CreateShipmentDto, ListShipmentsDto, UpdateCourierAccountDto } from './dto/shipment.dto';
import { ShipmentsService } from './shipments.service';

@ApiTags('Courier account')
@RequirePermissions(PERMISSIONS.TENANT_MANAGE)
@Controller('courier-account')
export class CourierAccountsController {
  constructor(private readonly accounts: CourierAccountsService) {}

  @Get()
  get(@CurrentTenant() ctx: TenantContext) {
    return this.accounts.get(ctx);
  }

  // Every save can ask the provider whether the keys are right.
  @AuthThrottle()
  @Put()
  @ResponseMessage('Courier account updated')
  update(@CurrentTenant() ctx: TenantContext, @Body() dto: UpdateCourierAccountDto) {
    return this.accounts.update(ctx, dto);
  }
}

@ApiTags('Shipments')
@Controller('shipments')
export class ShipmentsController {
  constructor(
    private readonly shipments: ShipmentsService,
    private readonly accounts: CourierAccountsService,
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.ORDERS_READ)
  list(@CurrentTenant() ctx: TenantContext, @Query() q: ListShipmentsDto) {
    return this.shipments.list(ctx, q);
  }

  @Get('couriers')
  @RequirePermissions(PERMISSIONS.ORDERS_READ)
  couriers(@CurrentTenant() ctx: TenantContext) {
    return this.accounts.available(ctx);
  }
}

@ApiTags('Orders')
@RequirePermissions(PERMISSIONS.ORDERS_MANAGE)
@Controller('orders/:id/shipments')
export class OrderShipmentsController {
  constructor(private readonly shipments: ShipmentsService) {}

  @Post()
  @Idempotent()
  @ResponseMessage('Shipment created')
  create(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateShipmentDto,
  ) {
    return this.shipments.create(ctx, id, dto);
  }

  @Post(':shipmentId/cancel')
  @HttpCode(HttpStatus.OK)
  @Idempotent()
  @ResponseMessage('Shipment cancelled')
  cancel(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('shipmentId', ParseUUIDPipe) shipmentId: string,
  ) {
    return this.shipments.cancel(ctx, id, shipmentId);
  }

  /** Safe to repeat, so no idempotency key is needed. */
  @Post(':shipmentId/check')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Shipment checked')
  check(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('shipmentId', ParseUUIDPipe) shipmentId: string,
  ) {
    return this.shipments.refresh(ctx, id, shipmentId);
  }
}
