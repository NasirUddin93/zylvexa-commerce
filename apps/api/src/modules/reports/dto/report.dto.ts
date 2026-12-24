import { applyDecorators } from '@nestjs/common';
import { SALES_CHANNELS, type SalesChannel } from '@zylvexa/contracts';
import { IsIn, IsISO8601, IsOptional, IsUUID, Matches } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export const SALES_GROUPS = ['day', 'month', 'branch', 'channel'] as const;
export type SalesGroup = (typeof SALES_GROUPS)[number];
export const PRODUCT_SORTS = ['quantity', 'revenue', 'profit'] as const;
export type ProductSort = (typeof PRODUCT_SORTS)[number];

const IsDay = () =>
  applyDecorators(
    Matches(/^\d{4}-\d{2}-\d{2}$/, { message: '$property must be a date (YYYY-MM-DD)' }),
    IsISO8601({ strict: true }),
  );

/** `format=csv` answers with the whole report as a file instead of JSON. */
class ReportQueryDto extends PaginationQueryDto {
  @IsOptional() @IsUUID() warehouseId?: string;
  @IsOptional() @IsIn(['json', 'csv']) format?: 'json' | 'csv';
}

export class PeriodReportDto extends ReportQueryDto {
  /** First day, YYYY-MM-DD, in the time zone of the business. */
  @IsDay() from: string;
  /** Last day, included. */
  @IsDay() to: string;
}

export class SalesReportQueryDto extends PeriodReportDto {
  @IsIn(SALES_GROUPS) groupBy: SalesGroup;
  @IsOptional() @IsIn(SALES_CHANNELS) channel?: SalesChannel;
}

export class ProductReportQueryDto extends PeriodReportDto {
  @IsOptional() @IsIn(PRODUCT_SORTS) sortBy?: ProductSort;
  @IsOptional() @IsIn(SALES_CHANNELS) channel?: SalesChannel;
}

export class StockReportQueryDto extends ReportQueryDto {}
