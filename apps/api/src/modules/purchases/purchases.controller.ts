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
import { CurrentTenant, RequirePermissions } from '../../common/decorators/auth.decorators';
import { Idempotent, ResponseMessage } from '../../common/decorators/http.decorators';
import {
  CreatePurchaseOrderDto,
  CreateSupplierReturnDto,
  ListPurchaseOrdersDto,
  ListReceiptsDto,
  ListSupplierReturnsDto,
  PurchaseReasonDto,
  PurchaseReportDto,
  ReceiveGoodsDto,
  UpdatePurchaseOrderDto,
} from './dto/purchase.dto';
import { GoodsReceiptsService } from './goods-receipts.service';
import { PurchaseOrdersService } from './purchase-orders.service';
import { PurchaseReportsService } from './purchase-reports.service';
import { SupplierReturnsService } from './supplier-returns.service';

@ApiTags('Purchasing')
@Controller('purchase-orders')
export class PurchaseOrdersController {
  constructor(
    private readonly orders: PurchaseOrdersService,
    private readonly receipts: GoodsReceiptsService,
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.PURCHASES_READ)
  list(@CurrentTenant() ctx: TenantContext, @Query() q: ListPurchaseOrdersDto) {
    return this.orders.list(ctx, q);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.PURCHASES_READ)
  get(@CurrentTenant() ctx: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.get(ctx, id);
  }

  @Post()
  @Idempotent()
  @RequirePermissions(PERMISSIONS.PURCHASES_MANAGE)
  @ResponseMessage('Purchase order created')
  create(@CurrentTenant() ctx: TenantContext, @Body() dto: CreatePurchaseOrderDto) {
    return this.orders.create(ctx, dto);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.PURCHASES_MANAGE)
  @ResponseMessage('Purchase order updated')
  update(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePurchaseOrderDto,
  ) {
    return this.orders.update(ctx, id, dto);
  }

  @Post(':id/submit')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.PURCHASES_MANAGE)
  @ResponseMessage('Purchase order submitted for approval')
  submit(@CurrentTenant() ctx: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.submit(ctx, id);
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.PURCHASES_APPROVE)
  @ResponseMessage('Purchase order approved')
  approve(@CurrentTenant() ctx: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.approve(ctx, id);
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.PURCHASES_APPROVE)
  @ResponseMessage('Purchase order returned to draft')
  reject(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PurchaseReasonDto,
  ) {
    return this.orders.reject(ctx, id, dto.reason);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.PURCHASES_MANAGE)
  @ResponseMessage('Purchase order cancelled')
  cancel(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PurchaseReasonDto,
  ) {
    return this.orders.cancel(ctx, id, dto.reason);
  }

  @Post(':id/close')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.PURCHASES_MANAGE)
  @ResponseMessage('Purchase order closed')
  close(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PurchaseReasonDto,
  ) {
    return this.orders.close(ctx, id, dto.reason);
  }

  @Post(':id/receipts')
  @Idempotent()
  @RequirePermissions(PERMISSIONS.PURCHASES_MANAGE)
  @ResponseMessage('Goods received')
  receive(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReceiveGoodsDto,
  ) {
    return this.receipts.receive(ctx, id, dto);
  }
}

@ApiTags('Purchasing')
@Controller()
export class PurchasingDocumentsController {
  constructor(
    private readonly receipts: GoodsReceiptsService,
    private readonly returns: SupplierReturnsService,
    private readonly reports: PurchaseReportsService,
  ) {}

  @Get('goods-receipts')
  @RequirePermissions(PERMISSIONS.PURCHASES_READ)
  listReceipts(@CurrentTenant() ctx: TenantContext, @Query() q: ListReceiptsDto) {
    return this.receipts.list(ctx, q);
  }

  @Get('goods-receipts/:id')
  @RequirePermissions(PERMISSIONS.PURCHASES_READ)
  getReceipt(@CurrentTenant() ctx: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.receipts.get(ctx, id);
  }

  @Post('goods-receipts/:id/returns')
  @Idempotent()
  @RequirePermissions(PERMISSIONS.PURCHASES_MANAGE)
  @ResponseMessage('Goods returned to supplier')
  createReturn(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateSupplierReturnDto,
  ) {
    return this.returns.create(ctx, id, dto);
  }

  @Get('supplier-returns')
  @RequirePermissions(PERMISSIONS.PURCHASES_READ)
  listReturns(@CurrentTenant() ctx: TenantContext, @Query() q: ListSupplierReturnsDto) {
    return this.returns.list(ctx, q);
  }

  @Get('supplier-returns/:id')
  @RequirePermissions(PERMISSIONS.PURCHASES_READ)
  getReturn(@CurrentTenant() ctx: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.returns.get(ctx, id);
  }

  @Get('reports/purchases/summary')
  @RequirePermissions(PERMISSIONS.REPORTS_VIEW)
  summary(@CurrentTenant() ctx: TenantContext, @Query() q: PurchaseReportDto) {
    return this.reports.summary(ctx, q);
  }

  @Get('reports/purchases/by-product')
  @RequirePermissions(PERMISSIONS.REPORTS_VIEW)
  byProduct(@CurrentTenant() ctx: TenantContext, @Query() q: PurchaseReportDto) {
    return this.reports.byProduct(ctx, q);
  }
}
