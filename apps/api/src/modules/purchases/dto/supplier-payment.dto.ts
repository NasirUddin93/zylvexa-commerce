import { Transform } from 'class-transformer';
import {
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { SUPPLIER_PAYMENT_METHODS, type SupplierPaymentMethod } from '@zylvexa/contracts';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateSupplierPaymentDto {
  @IsUUID()
  supplierId: string;

  /** Amount in the business currency, as a decimal string greater than zero. */
  @Matches(/^(?=.*[1-9])\d{1,15}(\.\d{1,4})?$/, {
    message: 'amount must be a decimal string greater than 0',
  })
  amount: string;

  @IsIn(SUPPLIER_PAYMENT_METHODS)
  method: SupplierPaymentMethod;

  /** Cheque number, bank or mobile banking transaction ID. */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  reference?: string;

  /** Day the money was paid, YYYY-MM-DD. Not later than today in the business time zone. */
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'paidOn must be a date (YYYY-MM-DD)' })
  @IsISO8601({ strict: true })
  paidOn: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class VoidSupplierPaymentDto {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  reason: string;
}

export class ListSupplierPaymentsDto extends PaginationQueryDto {
  @IsOptional() @IsUUID() supplierId?: string;
}

export class SupplierBalancesDto {
  @IsOptional() @IsUUID() supplierId?: string;
}
