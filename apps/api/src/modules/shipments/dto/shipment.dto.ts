import { IsBoolean, IsIn, IsOptional, IsUrl, IsUUID, MaxLength, ValidateIf } from 'class-validator';
import { type Courier, COURIERS, SHIPMENT_STATUSES, type ShipmentStatus } from '@zylvexa/contracts';
import { IsText } from '../../../common/dto/field.decorators';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class UpdateCourierAccountDto {
  @IsBoolean()
  isEnabled: boolean;

  /** Leave both keys out to keep the saved ones. */
  @IsOptional()
  @IsText(200)
  apiKey?: string;

  @IsOptional()
  @IsText(200)
  secretKey?: string;
}

export class CreateShipmentDto {
  /** STEADFAST books the parcel there. OTHER only records who carries it. */
  @IsIn(COURIERS)
  courier: Courier;

  @ValidateIf((o: CreateShipmentDto) => o.courier === 'OTHER')
  @IsText(60)
  courierName?: string;

  @IsOptional()
  @IsText(100)
  trackingNumber?: string;

  /** Page on which the customer can follow the parcel. */
  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(500)
  trackingUrl?: string;
}

/** `search` matches the order number, our reference or the tracking number. */
export class ListShipmentsDto extends PaginationQueryDto {
  @IsOptional() @IsIn(SHIPMENT_STATUSES) status?: ShipmentStatus;
  @IsOptional() @IsUUID() warehouseId?: string;
}
