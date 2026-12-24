import { BILLING_INTERVALS, type BillingInterval } from '@zylvexa/contracts';
import { IsIn } from 'class-validator';
import { IsPhone, IsText } from '../../../common/dto/field.decorators';

export class ChoosePlanDto {
  @IsText(30)
  planCode: string;

  @IsIn(BILLING_INTERVALS)
  interval: BillingInterval;
}

export class BillingDetailsInputDto {
  @IsText(160, 2)
  name: string;

  @IsPhone()
  phone: string;

  @IsText(200)
  address: string;

  @IsText(100)
  city: string;
}
