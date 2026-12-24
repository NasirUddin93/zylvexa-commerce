import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PERMISSIONS } from '@zylvexa/contracts';
import {
  CurrentTenant,
  RequirePermissions,
  WorksWithoutSubscription,
} from '../../common/decorators/auth.decorators';
import { ResponseMessage } from '../../common/decorators/http.decorators';
import { type TenantContext } from '../../common/context/tenant-context';
import { BranchesService } from './branches.service';
import { CreateBranchDto, UpdateBranchDto } from './dto/branch.dto';

@ApiTags('Branches')
@Controller('branches')
export class BranchesController {
  constructor(private readonly branches: BranchesService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.BRANCHES_READ)
  list(@CurrentTenant() ctx: TenantContext) {
    return this.branches.list(ctx);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.BRANCHES_READ)
  get(@CurrentTenant() ctx: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.branches.get(ctx, id);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.BRANCHES_MANAGE)
  @ResponseMessage('Branch created')
  create(@CurrentTenant() ctx: TenantContext, @Body() dto: CreateBranchDto) {
    return this.branches.create(ctx, dto);
  }

  @Patch(':id')
  @WorksWithoutSubscription()
  @RequirePermissions(PERMISSIONS.BRANCHES_MANAGE)
  @ResponseMessage('Branch updated')
  update(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBranchDto,
  ) {
    return this.branches.update(ctx, id, dto);
  }
}
