import { OmitType, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { PRODUCT_STATUSES, type ProductStatus } from '@zylvexa/contracts';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
/** Non-negative decimal with up to 4 fraction digits, sent as a string (never a float). */
export const MONEY_RE = /^\d{1,15}(\.\d{1,4})?$/;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export class CreateCategoryDto {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name: string;

  @IsOptional()
  @Matches(SLUG_RE)
  @MaxLength(140)
  slug?: string;

  @IsOptional()
  @IsUUID()
  parentId?: string | null;
}
export class UpdateCategoryDto extends PartialType(CreateCategoryDto) {}

export class CreateBrandDto {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name: string;

  @IsOptional()
  @Matches(SLUG_RE)
  @MaxLength(140)
  slug?: string;
}
export class UpdateBrandDto extends PartialType(CreateBrandDto) {}

export class VariantInputDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @Matches(/^[A-Z0-9][A-Z0-9._-]{0,63}$/, {
    message: 'sku must be letters, digits, ., _ or - (max 64)',
  })
  sku: string;

  @IsOptional()
  @Matches(/^[A-Za-z0-9-]{4,64}$/, { message: 'barcode must be 4-64 letters, digits or hyphens' })
  barcode?: string | null;

  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name: string;

  /** Selling price as a decimal string, e.g. "1250.00". */
  @Matches(MONEY_RE, {
    message: 'price must be a non-negative decimal string with up to 4 decimals',
  })
  price: string;

  @IsOptional()
  @Matches(MONEY_RE, {
    message: 'costPrice must be a non-negative decimal string with up to 4 decimals',
  })
  costPrice?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  lowStockThreshold?: number;

  @IsOptional()
  @IsObject()
  attributes?: Record<string, string>;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
export class UpdateVariantDto extends PartialType(VariantInputDto) {}

export class ImageInputDto {
  @IsUrl({ protocols: ['https', 'http'], require_protocol: true })
  @MaxLength(1024)
  url: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  alt?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  position?: number;
}

export class CreateProductDto {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name: string;

  @IsOptional()
  @Matches(SLUG_RE)
  @MaxLength(220)
  slug?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20_000)
  description?: string;

  @IsOptional()
  @IsIn(PRODUCT_STATUSES)
  status?: ProductStatus;

  @IsOptional()
  @IsUUID()
  categoryId?: string | null;

  @IsOptional()
  @IsUUID()
  brandId?: string | null;

  /** VAT/tax percentage as a decimal string, e.g. "15". */
  @IsOptional()
  @Matches(/^\d{1,3}(\.\d{1,4})?$/)
  taxRate?: string;

  @IsOptional()
  @IsBoolean()
  trackInventory?: boolean;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => VariantInputDto)
  variants: VariantInputDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => ImageInputDto)
  images?: ImageInputDto[];
}

export class UpdateProductDto extends PartialType(
  OmitType(CreateProductDto, ['variants', 'images'] as const),
) {}

export class ListProductsDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(PRODUCT_STATUSES)
  status?: ProductStatus;

  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @IsOptional()
  @IsUUID()
  brandId?: string;

  @IsOptional()
  @IsIn(['name', 'createdAt', 'updatedAt'])
  sortBy?: 'name' | 'createdAt' | 'updatedAt';
}

export class LookupVariantDto {
  /** Barcode or SKU (POS scanning). */
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  code: string;
}
