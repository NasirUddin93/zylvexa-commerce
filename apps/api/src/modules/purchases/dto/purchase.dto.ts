import { PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsRFC3339,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  PURCHASE_ORDER_STATUSES,
  type PurchaseOrderStatus,
  SUPPLIER_RETURN_REASONS,
  type SupplierReturnReason,
} from '@zylvexa/contracts';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

const MAX_QTY = 1_000_000;
const uniqueVariant = { message: 'Each variant may appear only once per request' };

export class PurchaseOrderItemDto {
  @IsUUID()
  variantId: string;

  @IsInt()
  @Min(1)
  @Max(MAX_QTY)
  quantity: number;

  /** Agreed cost per unit before tax, as a decimal string. */
  @Matches(/^\d{1,15}(\.\d{1,4})?$/, {
    message: 'unitCost must be a non-negative decimal string with up to 4 decimals',
  })
  unitCost: string;

  /** Tax percentage charged by the supplier, 0–100 (default 0). */
  @IsOptional()
  @Matches(/^(100(\.0{1,4})?|\d{1,2}(\.\d{1,4})?)$/, {
    message: 'taxRate must be a decimal string between 0 and 100',
  })
  taxRate?: string;
}

export class CreatePurchaseOrderDto {
  @IsUUID()
  supplierId: string;

  /** Warehouse that will receive the goods. */
  @IsUUID()
  warehouseId: string;

  /** Expected delivery date, YYYY-MM-DD. */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'expectedOn must be a date (YYYY-MM-DD)' })
  @IsISO8601({ strict: true })
  expectedOn?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string | null;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ArrayUnique((i: PurchaseOrderItemDto) => i?.variantId, uniqueVariant)
  @ValidateNested({ each: true })
  @Type(() => PurchaseOrderItemDto)
  items: PurchaseOrderItemDto[];
}

/** Drafts only. `items`, when sent, replaces every line. */
export class UpdatePurchaseOrderDto extends PartialType(CreatePurchaseOrderDto, {
  skipNullProperties: false,
}) {}

export class PurchaseReasonDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class QuantityItemDto {
  @IsUUID()
  variantId: string;

  @IsInt()
  @Min(1)
  @Max(MAX_QTY)
  quantity: number;
}

export class ReceiveGoodsDto {
  /** The supplier's delivery note or invoice number. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  supplierReference?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ArrayUnique((i: QuantityItemDto) => i?.variantId, uniqueVariant)
  @ValidateNested({ each: true })
  @Type(() => QuantityItemDto)
  items: QuantityItemDto[];
}

export class CreateSupplierReturnDto {
  @IsIn(SUPPLIER_RETURN_REASONS)
  reason: SupplierReturnReason;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ArrayUnique((i: QuantityItemDto) => i?.variantId, uniqueVariant)
  @ValidateNested({ each: true })
  @Type(() => QuantityItemDto)
  items: QuantityItemDto[];
}

export class ListPurchaseOrdersDto extends PaginationQueryDto {
  @IsOptional() @IsIn(PURCHASE_ORDER_STATUSES) status?: PurchaseOrderStatus;
  @IsOptional() @IsUUID() supplierId?: string;
  @IsOptional() @IsUUID() warehouseId?: string;
}

export class ListReceiptsDto extends PaginationQueryDto {
  @IsOptional() @IsUUID() purchaseOrderId?: string;
  @IsOptional() @IsUUID() supplierId?: string;
  @IsOptional() @IsUUID() warehouseId?: string;
}

export class ListSupplierReturnsDto extends PaginationQueryDto {
  @IsOptional() @IsUUID() goodsReceiptId?: string;
  @IsOptional() @IsUUID() purchaseOrderId?: string;
  @IsOptional() @IsUUID() supplierId?: string;
  @IsOptional() @IsUUID() warehouseId?: string;
}

export class PurchaseReportDto {
  /** Inclusive start, with an explicit UTC offset (e.g. 2026-12-01T00:00:00+06:00). */
  @IsRFC3339()
  from: string;

  /** Exclusive end, with an explicit UTC offset. */
  @IsRFC3339()
  to: string;

  @IsOptional() @IsUUID() supplierId?: string;
  @IsOptional() @IsUUID() warehouseId?: string;
}
