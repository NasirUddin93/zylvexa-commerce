import { PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEmail, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateSupplierDto {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  name: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(120) contactName?: string | null;
  @IsOptional() @Transform(trim) @IsEmail() @MaxLength(254) email?: string | null;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(30) phone?: string | null;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(500) address?: string | null;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(60) taxNumber?: string | null;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(500) note?: string | null;
}

// skipNullProperties: false → required fields may be omitted, but not set to null.
export class UpdateSupplierDto extends PartialType(CreateSupplierDto, {
  skipNullProperties: false,
}) {
  /** Inactive suppliers keep their history but cannot receive new purchase orders. */
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

const toBool = ({ value }: { value: unknown }) =>
  value === true || value === 'true' || value === '1';

export class ListSuppliersDto extends PaginationQueryDto {
  @IsOptional() @Transform(toBool) @IsBoolean() isActive?: boolean;
}
