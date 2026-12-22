import { OmitType, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const upper = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

export class CreateWarehouseDto {
  @IsUUID()
  branchId: string;

  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name: string;

  @Transform(upper)
  @Matches(/^[A-Z0-9][A-Z0-9-]{0,29}$/, {
    message: 'code must be letters, digits or hyphens (max 30)',
  })
  code: string;
}

export class UpdateWarehouseDto extends PartialType(
  OmitType(CreateWarehouseDto, ['branchId'] as const),
) {
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class ListWarehousesDto {
  @IsOptional()
  @IsUUID()
  branchId?: string;
}

export class CreateLocationDto {
  @Transform(upper)
  @Matches(/^[A-Z0-9][A-Z0-9-]{0,39}$/, {
    message: 'code must be letters, digits or hyphens (max 40)',
  })
  code: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  description?: string;
}
