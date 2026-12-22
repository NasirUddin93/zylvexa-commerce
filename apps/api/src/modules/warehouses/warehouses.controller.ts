import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PERMISSIONS } from '@zylvexa/contracts';
import { CurrentTenant, RequirePermissions } from '../../common/decorators/auth.decorators';
import { ResponseMessage } from '../../common/decorators/http.decorators';
import { type TenantContext } from '../../common/context/tenant-context';
import {
  CreateLocationDto,
  CreateWarehouseDto,
  ListWarehousesDto,
  UpdateWarehouseDto,
} from './dto/warehouse.dto';
import { WarehousesService } from './warehouses.service';

@ApiTags('Warehouses')
@Controller('warehouses')
export class WarehousesController {
  constructor(private readonly warehouses: WarehousesService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.WAREHOUSES_READ)
  list(@CurrentTenant() ctx: TenantContext, @Query() q: ListWarehousesDto) {
    return this.warehouses.list(ctx, q.branchId);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.WAREHOUSES_READ)
  get(@CurrentTenant() ctx: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.warehouses.get(ctx, id);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.WAREHOUSES_MANAGE)
  @ResponseMessage('Warehouse created')
  create(@CurrentTenant() ctx: TenantContext, @Body() dto: CreateWarehouseDto) {
    return this.warehouses.create(ctx, dto);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.WAREHOUSES_MANAGE)
  @ResponseMessage('Warehouse updated')
  update(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateWarehouseDto,
  ) {
    return this.warehouses.update(ctx, id, dto);
  }

  @Get(':id/locations')
  @RequirePermissions(PERMISSIONS.WAREHOUSES_READ)
  locations(@CurrentTenant() ctx: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.warehouses.listLocations(ctx, id);
  }

  @Post(':id/locations')
  @RequirePermissions(PERMISSIONS.WAREHOUSES_MANAGE)
  @ResponseMessage('Location created')
  createLocation(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateLocationDto,
  ) {
    return this.warehouses.createLocation(ctx, id, dto);
  }
}
