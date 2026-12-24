import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsRFC3339,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  POS_CASH_MOVEMENT_TYPES,
  POS_PAYMENT_METHODS,
  POS_RETURN_REASONS,
  POS_SESSION_STATUSES,
  type PosCashMovementType,
  type PosPaymentMethod,
  type PosReturnReason,
  type PosSessionStatus,
} from '@zylvexa/contracts';
import { IsMoney, IsText } from '../../../common/dto/field.decorators';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { ReceivedItemDto } from '../../returns/dto/return.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const upper = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

export class CreateTerminalDto {
  /** Warehouse whose stock the terminal sells. Cannot be changed later. */
  @IsUUID()
  warehouseId: string;

  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name: string;

  /** Prefix of receipt numbers, e.g. "DHK-T1". Cannot be changed later. */
  @Transform(upper)
  @Matches(/^[A-Z0-9][A-Z0-9-]{0,19}$/, {
    message: 'code must be letters, digits or hyphens (max 20)',
  })
  code: string;
}

export class UpdateTerminalDto {
  // ValidateIf instead of IsOptional: the name may be omitted, but not set to null.
  @ValidateIf((o: UpdateTerminalDto) => o.name !== undefined)
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name?: string;

  @ValidateIf((o: UpdateTerminalDto) => o.isActive !== undefined)
  @IsBoolean()
  isActive?: boolean;
}

export class ListTerminalsDto {
  @IsOptional() @IsUUID() warehouseId?: string;
}

export class OpenSessionDto {
  @IsUUID()
  terminalId: string;

  /** Cash in the drawer at the start of the shift. */
  @IsMoney()
  openingCash: string;
}

export class CloseSessionDto {
  /** Cash physically counted in the drawer. */
  @IsMoney()
  countedCash: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class CashMovementDto {
  @IsIn(POS_CASH_MOVEMENT_TYPES)
  type: PosCashMovementType;

  @IsMoney()
  amount: string;

  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  reason: string;
}

export class ListSessionsDto extends PaginationQueryDto {
  @IsOptional() @IsIn(POS_SESSION_STATUSES) status?: PosSessionStatus;
  @IsOptional() @IsUUID() terminalId?: string;
  @IsOptional() @IsUUID() warehouseId?: string;
  @IsOptional() @IsUUID() cashierId?: string;
}

export class ListPosProductsDto extends PaginationQueryDto {
  /** Warehouse whose availability is shown. */
  @IsUUID()
  warehouseId: string;

  /** Scanned code: matches a barcode or SKU exactly. */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  code?: string;

  /** Comma-separated variant IDs, to refresh the prices and stock of a cart. */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.split(',') : value,
  )
  @IsArray()
  @ArrayMaxSize(100)
  @IsUUID(undefined, { each: true })
  variantIds?: string[];
}

export class SaleItemDto {
  @IsUUID()
  variantId: string;

  @IsInt()
  @Min(1)
  @Max(1_000_000)
  quantity: number;

  /** Amount taken off the whole line, before tax. Requires `pos.discount`. */
  @IsOptional()
  @IsMoney()
  discount?: string;
}

export class SalePaymentDto {
  @IsIn(POS_PAYMENT_METHODS)
  method: PosPaymentMethod;

  /** Amount paid. For cash this is what the customer hands over; change is calculated. */
  @IsMoney()
  amount: string;

  /** Card slip or mobile wallet transaction number. */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  reference?: string;
}

export class CreateSaleDto {
  /** Total shown to the customer. The sale is rejected if prices have changed since. */
  @IsMoney()
  expectedTotal: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ArrayUnique((i: SaleItemDto) => i?.variantId, {
    message: 'Each variant may appear only once per request',
  })
  @ValidateNested({ each: true })
  @Type(() => SaleItemDto)
  items: SaleItemDto[];

  /** Empty only when the total is zero. */
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => SalePaymentDto)
  payments: SalePaymentDto[];
}

export class CreatePosReturnDto {
  /** Open session whose drawer pays the customer and whose warehouse gets the goods. */
  @IsUUID()
  sessionId: string;

  /** Amount shown to the customer. The return is refused if it is not what they paid. */
  @IsMoney()
  expectedTotal: string;

  @IsIn(POS_RETURN_REASONS)
  reason: PosReturnReason;

  /** How the money goes back. */
  @IsIn(POS_PAYMENT_METHODS)
  refundMethod: PosPaymentMethod;

  /** Card slip or mobile wallet transaction number. */
  @IsOptional()
  @IsText(100)
  refundReference?: string;

  /** Internal; not on the receipt. */
  @IsOptional()
  @IsText(500)
  note?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ArrayUnique((i: ReceivedItemDto) => i?.variantId)
  @ValidateNested({ each: true })
  @Type(() => ReceivedItemDto)
  items: ReceivedItemDto[];
}

export class ListSalesDto extends PaginationQueryDto {
  @IsOptional() @IsUUID() sessionId?: string;
  @IsOptional() @IsUUID() warehouseId?: string;
}

export class PosReportDto {
  /** Inclusive start, with an explicit UTC offset (e.g. 2026-12-01T00:00:00+06:00). */
  @IsRFC3339()
  from: string;

  /** Exclusive end, with an explicit UTC offset. */
  @IsRFC3339()
  to: string;

  @IsOptional() @IsUUID() warehouseId?: string;
}
