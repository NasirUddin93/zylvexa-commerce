import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PERMISSIONS } from '@zylvexa/contracts';
import { type TenantContext } from '../../common/context/tenant-context';
import {
  CurrentTenant,
  RequirePermissions,
  WorksWithoutSubscription,
} from '../../common/decorators/auth.decorators';
import { Idempotent, ResponseMessage } from '../../common/decorators/http.decorators';
import {
  CashMovementDto,
  CloseSessionDto,
  CreatePosReturnDto,
  CreateSaleDto,
  CreateTerminalDto,
  ListPosProductsDto,
  ListSalesDto,
  ListSessionsDto,
  ListTerminalsDto,
  OpenSessionDto,
  PosReportDto,
  UpdateTerminalDto,
} from './dto/pos.dto';
import { PosProductsService } from './pos-products.service';
import { PosReportsService } from './pos-reports.service';
import { PosReturnsService } from './pos-returns.service';
import { PosSalesService } from './pos-sales.service';
import { PosSessionsService } from './pos-sessions.service';
import { PosTerminalsService } from './pos-terminals.service';

@ApiTags('POS')
@Controller()
export class PosController {
  constructor(
    private readonly terminals: PosTerminalsService,
    private readonly sessions: PosSessionsService,
    private readonly sales: PosSalesService,
    private readonly returns: PosReturnsService,
    private readonly products: PosProductsService,
    private readonly reports: PosReportsService,
  ) {}

  @Get('pos/terminals')
  @RequirePermissions(PERMISSIONS.POS_SELL)
  listTerminals(@CurrentTenant() ctx: TenantContext, @Query() q: ListTerminalsDto) {
    return this.terminals.list(ctx, q);
  }

  @Post('pos/terminals')
  @RequirePermissions(PERMISSIONS.POS_MANAGE)
  @ResponseMessage('POS terminal created')
  createTerminal(@CurrentTenant() ctx: TenantContext, @Body() dto: CreateTerminalDto) {
    return this.terminals.create(ctx, dto);
  }

  @Patch('pos/terminals/:id')
  @RequirePermissions(PERMISSIONS.POS_MANAGE)
  @ResponseMessage('POS terminal updated')
  updateTerminal(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTerminalDto,
  ) {
    return this.terminals.update(ctx, id, dto);
  }

  @Get('pos/products')
  @RequirePermissions(PERMISSIONS.POS_SELL)
  listProducts(@CurrentTenant() ctx: TenantContext, @Query() q: ListPosProductsDto) {
    return this.products.list(ctx, q);
  }

  @Get('pos/sessions')
  @RequirePermissions(PERMISSIONS.POS_SELL)
  listSessions(@CurrentTenant() ctx: TenantContext, @Query() q: ListSessionsDto) {
    return this.sessions.list(ctx, q);
  }

  // Declared before `:id`, which would otherwise match "current".
  @Get('pos/sessions/current')
  @RequirePermissions(PERMISSIONS.POS_SELL)
  currentSession(@CurrentTenant() ctx: TenantContext) {
    return this.sessions.current(ctx);
  }

  @Get('pos/sessions/:id')
  @RequirePermissions(PERMISSIONS.POS_SELL)
  getSession(@CurrentTenant() ctx: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.sessions.summary(ctx, id);
  }

  @Post('pos/sessions')
  @Idempotent()
  @RequirePermissions(PERMISSIONS.POS_SELL)
  @ResponseMessage('POS session opened')
  openSession(@CurrentTenant() ctx: TenantContext, @Body() dto: OpenSessionDto) {
    return this.sessions.open(ctx, dto);
  }

  @Post('pos/sessions/:id/cash-movements')
  @Idempotent()
  @RequirePermissions(PERMISSIONS.POS_SELL)
  @ResponseMessage('Cash movement recorded')
  addCashMovement(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CashMovementDto,
  ) {
    return this.sessions.addCashMovement(ctx, id, dto);
  }

  @Post('pos/sessions/:id/close')
  @WorksWithoutSubscription()
  @HttpCode(HttpStatus.OK)
  @Idempotent()
  @RequirePermissions(PERMISSIONS.POS_SELL)
  @ResponseMessage('POS session closed')
  closeSession(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CloseSessionDto,
  ) {
    return this.sessions.close(ctx, id, dto);
  }

  @Post('pos/sessions/:id/sales')
  @Idempotent()
  @RequirePermissions(PERMISSIONS.POS_SELL)
  @ResponseMessage('Sale completed')
  createSale(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateSaleDto,
  ) {
    return this.sales.create(ctx, id, dto);
  }

  @Get('pos/sales')
  @RequirePermissions(PERMISSIONS.POS_SELL)
  listSales(@CurrentTenant() ctx: TenantContext, @Query() q: ListSalesDto) {
    return this.sales.list(ctx, q);
  }

  @Get('pos/sales/:id')
  @RequirePermissions(PERMISSIONS.POS_SELL)
  getSale(@CurrentTenant() ctx: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.sales.get(ctx, id);
  }

  @Get('pos/sales/:id/receipt')
  @RequirePermissions(PERMISSIONS.POS_SELL)
  getReceipt(@CurrentTenant() ctx: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.sales.receipt(ctx, id);
  }

  @Post('pos/sales/:id/returns')
  @Idempotent()
  @RequirePermissions(PERMISSIONS.POS_SELL, PERMISSIONS.POS_REFUND)
  @ResponseMessage('Goods taken back')
  createReturn(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreatePosReturnDto,
  ) {
    return this.returns.create(ctx, id, dto);
  }

  @Get('reports/pos/summary')
  @RequirePermissions(PERMISSIONS.REPORTS_VIEW)
  summary(@CurrentTenant() ctx: TenantContext, @Query() q: PosReportDto) {
    return this.reports.summary(ctx, q);
  }
}
