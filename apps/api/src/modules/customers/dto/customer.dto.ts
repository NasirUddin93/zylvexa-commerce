import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsISO31661Alpha2,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { CUSTOMER_STATUSES, type CustomerStatus } from '@zylvexa/contracts';
import { IsPhone, IsText } from '../../../common/dto/field.decorators';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import {
  ChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  PASSWORD_RULE,
  ResetPasswordDto,
} from '../../auth/dto/auth.dto';

export class RegisterCustomerDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail()
  @MaxLength(254)
  email: string;

  /** 10–128 characters, at least one letter and one number. */
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  @Matches(PASSWORD_RULE, {
    message: 'Password must contain at least one letter and one number',
  })
  password: string;

  @IsText(120, 2)
  name: string;

  @IsOptional()
  @IsPhone()
  phone?: string;
}

export class LoginCustomerDto extends LoginDto {}

export class ForgotCustomerPasswordDto extends ForgotPasswordDto {}

export class ResetCustomerPasswordDto extends ResetPasswordDto {}

export class ChangeCustomerPasswordDto extends ChangePasswordDto {}

export class UpdateCustomerProfileDto {
  // ValidateIf instead of IsOptional: the name may be omitted, but not set to null.
  @ValidateIf((o: UpdateCustomerProfileDto) => o.name !== undefined)
  @IsText(120, 2)
  name?: string;

  /** Null removes the number. */
  @IsOptional()
  @IsPhone()
  phone?: string | null;
}

export class AddressInputDto {
  @IsText(120, 2)
  recipientName: string;

  @IsPhone()
  phone: string;

  @IsText(200)
  line1: string;

  @IsOptional()
  @IsText(200)
  line2?: string | null;

  @IsText(100)
  city: string;

  /** District, state or province. */
  @IsOptional()
  @IsText(100)
  region?: string | null;

  @IsOptional()
  @IsText(20)
  postalCode?: string | null;

  /** ISO 3166-1 alpha-2, e.g. "BD". */
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsISO31661Alpha2()
  countryCode: string;
}

/** `search` matches the name, email or phone number. */
export class ListCustomersDto extends PaginationQueryDto {
  @IsOptional() @IsIn(CUSTOMER_STATUSES) status?: CustomerStatus;
}

export class UpdateCustomerDto {
  /** A disabled customer is signed out and cannot sign in. Existing orders are not affected. */
  @IsIn(CUSTOMER_STATUSES)
  status: CustomerStatus;
}
