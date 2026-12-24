import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { REFUND_CHANNELS, type RefundChannel } from '@zylvexa/contracts';
import { IsMoney, IsText } from '../../../common/dto/field.decorators';

export class UpdatePaymentAccountDto {
  /** Lets customers pay online. */
  @IsBoolean()
  isEnabled: boolean;

  /** False: test mode, in which no real money moves. */
  @IsBoolean()
  isLive: boolean;

  /** The store ID that SSLCommerz gave to the business. */
  @IsText(100)
  merchantId: string;

  /** The store password. Leave it out to keep the saved one. */
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  secret?: string;
}

export class CreateRefundDto {
  /** The payment to give money back from. */
  @IsUUID()
  orderPaymentId: string;

  @IsMoney()
  amount: string;

  /** PROVIDER sends the money back the way it came. MANUAL records money that staff gave back. */
  @IsIn(REFUND_CHANNELS)
  channel: RefundChannel;

  @IsText(200)
  reason: string;

  /** The return that the money is given back for. */
  @IsOptional()
  @IsUUID()
  orderReturnId?: string;

  /** Receipt or transfer number of a manual refund. */
  @IsOptional()
  @IsText(100)
  reference?: string;
}

/** The result of a refund that the provider never confirmed, as staff found it there. */
export class ResolveRefundDto {
  @IsBoolean()
  succeeded: boolean;

  @IsOptional()
  @IsText(500)
  note?: string;
}
