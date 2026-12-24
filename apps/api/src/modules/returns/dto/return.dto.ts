import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  ORDER_RETURN_REASONS,
  ORDER_RETURN_STATUSES,
  type OrderReturnReason,
  type OrderReturnStatus,
} from '@zylvexa/contracts';
import { IsText } from '../../../common/dto/field.decorators';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

const MAX_LINES = 200;
const MAX_QUANTITY = 1_000_000;

export class ReturnItemDto {
  @IsUUID()
  variantId: string;

  @IsInt()
  @Min(1)
  @Max(MAX_QUANTITY)
  quantity: number;
}

export class CreateReturnDto {
  @IsIn(ORDER_RETURN_REASONS)
  reason: OrderReturnReason;

  @IsOptional()
  @IsText(500)
  note?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_LINES)
  @ArrayUnique((i: ReturnItemDto) => i?.variantId)
  @ValidateNested({ each: true })
  @Type(() => ReturnItemDto)
  items: ReturnItemDto[];
}

export class DecideReturnDto {
  @IsBoolean()
  approved: boolean;

  /** The customer gets this by email. */
  @IsOptional()
  @IsText(500)
  reply?: string;
}

/** What arrived of one product, and what happens to it. */
export class ReceivedItemDto {
  @IsUUID()
  variantId: string;

  /** Goes back into stock. */
  @IsInt()
  @Min(0)
  @Max(MAX_QUANTITY)
  restock: number;

  /** Arrived, but cannot be sold again. */
  @IsInt()
  @Min(0)
  @Max(MAX_QUANTITY)
  discard: number;
}

export class ReceiveReturnDto {
  /** Products left out did not arrive. */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_LINES)
  @ArrayUnique((i: ReceivedItemDto) => i?.variantId)
  @ValidateNested({ each: true })
  @Type(() => ReceivedItemDto)
  items: ReceivedItemDto[];
}

/** `search` matches the return number, order number or customer name. */
export class ListReturnsDto extends PaginationQueryDto {
  @IsOptional() @IsIn(ORDER_RETURN_STATUSES) status?: OrderReturnStatus;
  @IsOptional() @IsUUID() warehouseId?: string;
}
