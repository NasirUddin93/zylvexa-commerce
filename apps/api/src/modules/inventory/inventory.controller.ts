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
import { CurrentTenant, RequirePermissions } from '../../common/decorators/auth.decorators';
import { Idempotent, ResponseMessage } from '../../common/decorators/http.decorators';
import { type TenantContext } from '../../common/context/tenant-context';
import { AdjustmentsService } from './adjustments.service';
import {
  CancelTransferDto,
  CreateAdjustmentDto,
  CreateReservationDto,
  CreateTransferDto,
  ListAdjustmentsDto,
  ListBalancesDto,
  ListMovementsDto,
  ListReservationsDto,
  ListTransfersDto,
  ReceiveTransferDto,
} from './dto/inventory.dto';
import { InventoryQueryService } from './inventory-query.service';
import { ReservationsService } from './reservations.service';
import { TransfersService } from './transfers.service';

@ApiTags('Inventory')
@Controller('inventory')
export class InventoryController {
  constructor(
    private readonly query: InventoryQueryService,
    private readonly adjustments: AdjustmentsService,
    private readonly transfers: TransfersService,
    private readonly reservations: ReservationsService,
  ) {}

  @Get('balances')
  @RequirePermissions(PERMISSIONS.INVENTORY_READ)
  balances(@CurrentTenant() ctx: TenantContext, @Query() q: ListBalancesDto) {
    return this.query.balances(ctx, q);
  }

  @Get('movements')
  @RequirePermissions(PERMISSIONS.INVENTORY_READ)
  movements(@CurrentTenant() ctx: TenantContext, @Query() q: ListMovementsDto) {
    return this.query.movements(ctx, q);
  }

  // ── Adjustments ──
  @Get('adjustments')
  @RequirePermissions(PERMISSIONS.INVENTORY_READ)
  listAdjustments(@CurrentTenant() ctx: TenantContext, @Query() q: ListAdjustmentsDto) {
    return this.adjustments.list(ctx, q);
  }

  @Post('adjustments')
  @Idempotent()
  @RequirePermissions(PERMISSIONS.INVENTORY_ADJUST)
  @ResponseMessage('Stock adjusted')
  adjust(@CurrentTenant() ctx: TenantContext, @Body() dto: CreateAdjustmentDto) {
    return this.adjustments.create(ctx, dto);
  }

  // ── Transfers ──
  @Get('transfers')
  @RequirePermissions(PERMISSIONS.INVENTORY_READ)
  listTransfers(@CurrentTenant() ctx: TenantContext, @Query() q: ListTransfersDto) {
    return this.transfers.list(ctx, q);
  }

  @Get('transfers/destinations')
  @RequirePermissions(PERMISSIONS.INVENTORY_TRANSFER)
  transferDestinations(@CurrentTenant() ctx: TenantContext) {
    return this.transfers.destinations(ctx);
  }

  @Get('transfers/:id')
  @RequirePermissions(PERMISSIONS.INVENTORY_READ)
  getTransfer(@CurrentTenant() ctx: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.transfers.get(ctx, id);
  }

  @Post('transfers')
  @Idempotent()
  @RequirePermissions(PERMISSIONS.INVENTORY_TRANSFER)
  @ResponseMessage('Transfer created')
  createTransfer(@CurrentTenant() ctx: TenantContext, @Body() dto: CreateTransferDto) {
    return this.transfers.create(ctx, dto);
  }

  @Post('transfers/:id/dispatch')
  @HttpCode(HttpStatus.OK)
  @Idempotent()
  @RequirePermissions(PERMISSIONS.INVENTORY_TRANSFER)
  @ResponseMessage('Transfer dispatched')
  dispatch(@CurrentTenant() ctx: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.transfers.dispatch(ctx, id);
  }

  @Post('transfers/:id/receive')
  @HttpCode(HttpStatus.OK)
  @Idempotent()
  @RequirePermissions(PERMISSIONS.INVENTORY_TRANSFER)
  @ResponseMessage('Transfer received')
  receive(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReceiveTransferDto,
  ) {
    return this.transfers.receive(ctx, id, dto);
  }

  @Post('transfers/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.INVENTORY_TRANSFER)
  @ResponseMessage('Transfer cancelled')
  cancel(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelTransferDto,
  ) {
    return this.transfers.cancel(ctx, id, dto.reason);
  }

  // ── Reservations ──
  @Get('reservations')
  @RequirePermissions(PERMISSIONS.INVENTORY_READ)
  listReservations(@CurrentTenant() ctx: TenantContext, @Query() q: ListReservationsDto) {
    return this.reservations.list(ctx, q);
  }

  @Post('reservations')
  @Idempotent()
  @RequirePermissions(PERMISSIONS.INVENTORY_RESERVE)
  @ResponseMessage('Stock reserved')
  reserve(@CurrentTenant() ctx: TenantContext, @Body() dto: CreateReservationDto) {
    return this.reservations.create(ctx, dto);
  }

  @Post('reservations/:id/release')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.INVENTORY_RESERVE)
  @ResponseMessage('Reservation released')
  release(@CurrentTenant() ctx: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.reservations.release(ctx, id);
  }

  @Post('reservations/:id/consume')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.INVENTORY_RESERVE)
  @ResponseMessage('Reservation consumed')
  consume(@CurrentTenant() ctx: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.reservations.consume(ctx, id);
  }
}
