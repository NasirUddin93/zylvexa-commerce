import { IsBoolean, IsUUID } from 'class-validator';
import { IsMoney } from '../../../common/dto/field.decorators';

export class UpdateOnlineStoreDto {
  /** Lets customers check out. */
  @IsBoolean()
  acceptsOrders: boolean;

  /** Warehouse that supplies online orders. Orders already placed keep their warehouse. */
  @IsUUID()
  warehouseId: string;

  /** Flat charge per order, in the business currency. */
  @IsMoney()
  deliveryFee: string;
}
