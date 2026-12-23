import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export const MAX_CART_LINES = 100;
const MAX_QUANTITY = 1000;

export class SetCartItemDto {
  /** Replaces the quantity in the cart. */
  @IsInt()
  @Min(1)
  @Max(MAX_QUANTITY)
  quantity: number;
}

export class MergeCartItemDto extends SetCartItemDto {
  @IsUUID()
  variantId: string;
}

export class MergeCartDto {
  @IsArray()
  @ArrayMaxSize(MAX_CART_LINES)
  @ArrayUnique((i: MergeCartItemDto) => i?.variantId, {
    message: 'Each variant may appear only once per request',
  })
  @ValidateNested({ each: true })
  @Type(() => MergeCartItemDto)
  items: MergeCartItemDto[];
}
