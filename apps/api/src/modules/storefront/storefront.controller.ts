import { Controller, Get, Headers, Param, Query } from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { STOREFRONT_HOST_HEADER } from '@zylvexa/contracts';
import { Public } from '../../common/decorators/auth.decorators';
import { Paginated } from '../../common/http/paginated';
import { StorefrontService } from './storefront.service';

export class StorefrontProductsQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(60) pageSize?: number;
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @Matches(/^[a-z0-9-]{1,140}$/) category?: string;
}

/** Public storefront API. The tenant is resolved from the (validated) storefront host. */
@ApiTags('Storefront (public)')
@ApiHeader({
  name: STOREFRONT_HOST_HEADER,
  required: true,
  description: 'Storefront host, e.g. shop-a.zylvexa.com',
})
@Public()
@Controller('storefront')
export class StorefrontController {
  constructor(private readonly storefront: StorefrontService) {}

  @Get('tenant')
  tenant(@Headers(STOREFRONT_HOST_HEADER) host?: string) {
    return this.storefront.resolveTenant(host);
  }

  @Get('categories')
  categories(@Headers(STOREFRONT_HOST_HEADER) host?: string) {
    return this.storefront.categories(host);
  }

  @Get('products')
  async products(
    @Headers(STOREFRONT_HOST_HEADER) host: string | undefined,
    @Query() q: StorefrontProductsQuery,
  ) {
    const result = await this.storefront.products(host, q);
    return new Paginated(result.items, result.meta.page, result.meta.pageSize, result.meta.total);
  }

  @Get('products/:slug')
  product(@Headers(STOREFRONT_HOST_HEADER) host: string | undefined, @Param('slug') slug: string) {
    return this.storefront.product(host, slug.slice(0, 220));
  }
}
