import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PERMISSIONS } from '@zylvexa/contracts';
import { type TenantContext } from '../../common/context/tenant-context';
import { CurrentTenant, RequirePermissions } from '../../common/decorators/auth.decorators';
import { ResponseMessage } from '../../common/decorators/http.decorators';
import { CreateSupplierDto, ListSuppliersDto, UpdateSupplierDto } from './dto/supplier.dto';
import { SuppliersService } from './suppliers.service';

@ApiTags('Suppliers')
@Controller('suppliers')
export class SuppliersController {
  constructor(private readonly suppliers: SuppliersService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.PURCHASES_READ)
  list(@CurrentTenant() ctx: TenantContext, @Query() q: ListSuppliersDto) {
    return this.suppliers.list(ctx, q);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.PURCHASES_READ)
  get(@CurrentTenant() ctx: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.suppliers.get(ctx, id);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.PURCHASES_MANAGE)
  @ResponseMessage('Supplier created')
  create(@CurrentTenant() ctx: TenantContext, @Body() dto: CreateSupplierDto) {
    return this.suppliers.create(ctx, dto);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.PURCHASES_MANAGE)
  @ResponseMessage('Supplier updated')
  update(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSupplierDto,
  ) {
    return this.suppliers.update(ctx, id, dto);
  }
}
