import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PERMISSIONS } from '@zylvexa/contracts';
import { type TenantContext } from '../../common/context/tenant-context';
import { CurrentTenant, RequirePermissions } from '../../common/decorators/auth.decorators';
import { ResponseMessage } from '../../common/decorators/http.decorators';
import { UpdateOnlineStoreDto } from './dto/online-store.dto';
import { OnlineStoreService } from './online-store.service';

@ApiTags('Online store settings')
@RequirePermissions(PERMISSIONS.TENANT_MANAGE)
@Controller('online-store')
export class OnlineStoreController {
  constructor(private readonly store: OnlineStoreService) {}

  @Get()
  get(@CurrentTenant() ctx: TenantContext) {
    return this.store.get(ctx);
  }

  @Put()
  @ResponseMessage('Online store updated')
  update(@CurrentTenant() ctx: TenantContext, @Body() dto: UpdateOnlineStoreDto) {
    return this.store.update(ctx, dto);
  }
}
