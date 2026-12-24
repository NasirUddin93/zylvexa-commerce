import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PERMISSIONS } from '@zylvexa/contracts';
import { type TenantContext } from '../../common/context/tenant-context';
import {
  AuthThrottle,
  CurrentTenant,
  RequirePermissions,
} from '../../common/decorators/auth.decorators';
import { ResponseMessage } from '../../common/decorators/http.decorators';
import { UpdatePaymentAccountDto } from './dto/payment.dto';
import { PaymentAccountsService } from './payment-accounts.service';

@ApiTags('Payment account')
@RequirePermissions(PERMISSIONS.TENANT_MANAGE)
@Controller('payment-account')
export class PaymentAccountsController {
  constructor(private readonly accounts: PaymentAccountsService) {}

  @Get()
  get(@CurrentTenant() ctx: TenantContext) {
    return this.accounts.get(ctx);
  }

  // Every save can ask the provider whether the keys are right.
  @AuthThrottle()
  @Put()
  @ResponseMessage('Payment account updated')
  update(@CurrentTenant() ctx: TenantContext, @Body() dto: UpdatePaymentAccountDto) {
    return this.accounts.update(ctx, dto);
  }
}
