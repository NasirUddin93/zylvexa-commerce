import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  NotEquals,
  ValidateNested,
} from 'class-validator';
import {
  ADJUSTMENT_REASONS,
  type AdjustmentReason,
  RESERVATION_STATUSES,
  type ReservationStatus,
  TRANSFER_STATUSES,
  type TransferStatus,
} from '@zylvexa/contracts';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

const MAX_QTY = 1_000_000;

export class AdjustmentItemDto {
  @IsUUID()
  variantId: string;

  /** Signed change: positive adds stock, negative removes it. */
  @IsInt()
  @NotEquals(0)
  @Min(-MAX_QTY)
  @Max(MAX_QTY)
  quantityDelta: number;
}

export class CreateAdjustmentDto {
  @IsUUID()
  warehouseId: string;

  @IsIn(ADJUSTMENT_REASONS)
  reason: AdjustmentReason;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => AdjustmentItemDto)
  items: AdjustmentItemDto[];
}

export class TransferItemDto {
  @IsUUID()
  variantId: string;

  @IsInt()
  @Min(1)
  @Max(MAX_QTY)
  quantity: number;
}

export class CreateTransferDto {
  @IsUUID()
  sourceWarehouseId: string;

  @IsUUID()
  destinationWarehouseId: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  /** Dispatch immediately (deduct source stock) instead of saving as a draft. */
  @IsOptional()
  @IsBoolean()
  dispatch?: boolean;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => TransferItemDto)
  items: TransferItemDto[];
}

export class ReceiveTransferDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => TransferItemDto)
  items: TransferItemDto[];
}

export class CancelTransferDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class CreateReservationDto {
  @IsUUID()
  warehouseId: string;

  @IsUUID()
  variantId: string;

  @IsInt()
  @Min(1)
  @Max(MAX_QTY)
  quantity: number;

  /** What the stock is held for, e.g. "order" / "pos_sale" / "cart". */
  @Matches(/^[a-z_]{2,50}$/)
  referenceType: string;

  @IsString()
  @MaxLength(100)
  referenceId: string;

  /** Minutes until an unconsumed reservation is released automatically (default 15). */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1440)
  ttlMinutes?: number;
}

const toBool = ({ value }: { value: unknown }) =>
  value === true || value === 'true' || value === '1';

export class ListBalancesDto extends PaginationQueryDto {
  @IsOptional() @IsUUID() warehouseId?: string;
  @IsOptional() @IsUUID() variantId?: string;
  @IsOptional() @Transform(toBool) @IsBoolean() lowStock?: boolean;
}

export class ListMovementsDto extends PaginationQueryDto {
  @IsOptional() @IsUUID() warehouseId?: string;
  @IsOptional() @IsUUID() variantId?: string;
  @IsOptional() @Matches(/^[a-z_]{2,50}$/) referenceType?: string;
  @IsOptional() @IsUUID() referenceId?: string;
}

export class ListTransfersDto extends PaginationQueryDto {
  @IsOptional() @IsIn(TRANSFER_STATUSES) status?: TransferStatus;
}

export class ListReservationsDto extends PaginationQueryDto {
  @IsOptional() @IsIn(RESERVATION_STATUSES) status?: ReservationStatus;
  @IsOptional() @IsUUID() variantId?: string;
}

export class ListAdjustmentsDto extends PaginationQueryDto {
  @IsOptional() @IsUUID() warehouseId?: string;
}
