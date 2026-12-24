import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { IsMoney, IsText } from '../../../common/dto/field.decorators';

export class DeliveryZoneInputDto {
  @IsText(60)
  name: string;

  @IsMoney()
  fee: string;

  /** Names of cities or districts. */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(100, { each: true })
  areas: string[];
}

export class UpdateOnlineStoreDto {
  /** Lets customers check out. */
  @IsBoolean()
  acceptsOrders: boolean;

  /** Warehouse that supplies online orders. Orders already placed keep their warehouse. */
  @IsUUID()
  warehouseId: string;

  /** Charge per order for every place without its own zone, in the business currency. */
  @IsMoney()
  deliveryFee: string;

  /** Replaces all zones. Leave it out to keep them. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => DeliveryZoneInputDto)
  deliveryZones?: DeliveryZoneInputDto[];

  /** Days after delivery in which customers can ask to return something; 0 turns this off. */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(365)
  returnDays?: number;
}
