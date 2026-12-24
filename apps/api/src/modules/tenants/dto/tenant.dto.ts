import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsDefined,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  IsTimeZone,
  IsUUID,
  Length,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const lower = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export const TENANT_SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,61}[a-z0-9])$/;
export const SUPPORTED_CURRENCIES = ['BDT', 'USD', 'EUR', 'GBP', 'INR'] as const;

export class CreateTenantDto {
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name: string;

  /** Subdomain-safe identifier; derived from the name when omitted. */
  @IsOptional()
  @Transform(lower)
  @Matches(TENANT_SLUG_RE, { message: 'slug must be 3-63 lowercase letters, digits or hyphens' })
  slug?: string;

  @IsOptional()
  @IsIn(SUPPORTED_CURRENCIES)
  currency?: string;

  @IsOptional()
  @IsTimeZone({ message: 'timezone must be a name such as Asia/Dhaka' })
  @MaxLength(64)
  timezone?: string;
}

export class UpdateTenantDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name?: string;

  @IsOptional()
  @IsTimeZone({ message: 'timezone must be a name such as Asia/Dhaka' })
  @MaxLength(64)
  timezone?: string;
}

export class UpsertSettingDto {
  /** Any JSON value (max 16 KB serialized). */
  @IsDefined()
  value: unknown;
}

export class AddDomainDto {
  @Transform(lower)
  @Matches(/^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/, {
    message: 'domain must be a valid hostname',
  })
  domain: string;
}

export class CreateInvitationDto {
  @Transform(lower)
  @IsEmail()
  @MaxLength(254)
  email: string;

  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(10)
  @IsUUID('all', { each: true })
  roleIds: string[];

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(100)
  @IsUUID('all', { each: true })
  branchIds?: string[];
}

export class AcceptInvitationDto {
  @IsString()
  @Length(10, 200)
  token: string;
}

export class UpdateMemberStatusDto {
  @IsIn(['ACTIVE', 'SUSPENDED'])
  status: 'ACTIVE' | 'SUSPENDED';
}

export class SetMemberRolesDto {
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(10)
  @IsUUID('all', { each: true })
  roleIds: string[];
}

export class SetMemberBranchesDto {
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(100)
  @IsUUID('all', { each: true })
  branchIds: string[];
}
