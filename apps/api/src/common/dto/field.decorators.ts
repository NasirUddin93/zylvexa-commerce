import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

/** Non-negative decimal string. Services also check the currency's precision. */
export const IsMoney = () =>
  Matches(/^\d{1,15}(\.\d{1,4})?$/, {
    message: '$property must be a non-negative decimal string with up to 4 decimals',
  });

/** Trimmed text that may not be blank. */
export const IsText = (maxLength: number, minLength = 1) =>
  applyDecorators(
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string' ? value.trim() : value,
    ),
    IsString(),
    MinLength(minLength),
    MaxLength(maxLength),
  );

/** At least 6 digits, with an optional leading + and common separators. */
export const IsPhone = () =>
  applyDecorators(
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string' ? value.trim() : value,
    ),
    MaxLength(30),
    Matches(/^\+?(?:[ ().-]*\d){6,15}$/, { message: '$property must be a valid phone number' }),
  );
