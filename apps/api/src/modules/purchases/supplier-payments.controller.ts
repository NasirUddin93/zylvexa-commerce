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
  CreateSupplierPaymentDto,
  ListSupplierPaymentsDto,
  SupplierBalancesDto,
  VoidSupplierPaymentDto,
} from './dto/supplier-payment.dto';
import { SupplierPaymentsService } from './supplier-payments.service';

@ApiTags('Purchasing')
@Controller()
@RequirePermissions(PERMISSIONS.PURCHASES_PAY)
export class SupplierPaymentsController {
  constructor(private readonly payments: SupplierPaymentsService) {}

  @Get('supplier-balances')
  balances(@CurrentTenant() ctx: TenantContext, @Query() q: SupplierBalancesDto) {
    return this.payments.balances(ctx, q.supplierId);
  }

  @Get('supplier-payments')
  list(@CurrentTenant() ctx: TenantContext, @Query() q: ListSupplierPaymentsDto) {
    return this.payments.list(ctx, q);
  }

  @Get('supplier-payments/:id')
  get(@CurrentTenant() ctx: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.payments.get(ctx, id);
  }

  @Post('supplier-payments')
  @Idempotent()
  @ResponseMessage('Supplier payment recorded')
  create(@CurrentTenant() ctx: TenantContext, @Body() dto: CreateSupplierPaymentDto) {
    return this.payments.create(ctx, dto);
  }

  @Post('supplier-payments/:id/void')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Supplier payment voided')
  void(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VoidSupplierPaymentDto,
  ) {
    return this.payments.void(ctx, id, dto.reason);
  }
}
