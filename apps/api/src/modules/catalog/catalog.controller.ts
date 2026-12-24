import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PERMISSIONS } from '@zylvexa/contracts';
import {
  CurrentTenant,
  RequirePermissions,
  WorksWithoutSubscription,
} from '../../common/decorators/auth.decorators';
import { ResponseMessage } from '../../common/decorators/http.decorators';
import { type TenantContext } from '../../common/context/tenant-context';
import {
  CreateBrandDto,
  CreateCategoryDto,
  CreateProductDto,
  ImageInputDto,
  ListProductsDto,
  LookupVariantDto,
  UpdateBrandDto,
  UpdateCategoryDto,
  UpdateProductDto,
  UpdateVariantDto,
  VariantInputDto,
} from './dto/catalog.dto';
import { ProductsService } from './products.service';
import { TaxonomyService } from './taxonomy.service';

@ApiTags('Catalog: products')
@Controller('products')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.PRODUCTS_READ)
  list(@CurrentTenant() ctx: TenantContext, @Query() q: ListProductsDto) {
    return this.products.list(ctx, q);
  }

  @Get('lookup')
  @RequirePermissions(PERMISSIONS.PRODUCTS_READ)
  lookup(@CurrentTenant() ctx: TenantContext, @Query() q: LookupVariantDto) {
    return this.products.lookup(ctx, q.code);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.PRODUCTS_READ)
  get(@CurrentTenant() ctx: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.products.get(ctx, id);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.PRODUCTS_CREATE)
  @ResponseMessage('Product created successfully')
  create(@CurrentTenant() ctx: TenantContext, @Body() dto: CreateProductDto) {
    return this.products.create(ctx, dto);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.PRODUCTS_UPDATE)
  @ResponseMessage('Product updated')
  update(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProductDto,
  ) {
    return this.products.update(ctx, id, dto);
  }

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.PRODUCTS_DELETE)
  @WorksWithoutSubscription()
  @ResponseMessage('Product archived')
  async archive(@CurrentTenant() ctx: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    await this.products.archive(ctx, id);
    return null;
  }

  @Post(':id/variants')
  @RequirePermissions(PERMISSIONS.PRODUCTS_UPDATE)
  @ResponseMessage('Variant created')
  addVariant(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VariantInputDto,
  ) {
    return this.products.addVariant(ctx, id, dto);
  }

  @Patch(':id/variants/:variantId')
  @RequirePermissions(PERMISSIONS.PRODUCTS_UPDATE)
  @ResponseMessage('Variant updated')
  updateVariant(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @Body() dto: UpdateVariantDto,
  ) {
    return this.products.updateVariant(ctx, id, variantId, dto);
  }

  @Post(':id/images')
  @RequirePermissions(PERMISSIONS.PRODUCTS_UPDATE)
  @ResponseMessage('Image added')
  addImage(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ImageInputDto,
  ) {
    return this.products.addImage(ctx, id, dto);
  }

  @Delete(':id/images/:imageId')
  @RequirePermissions(PERMISSIONS.PRODUCTS_UPDATE)
  @ResponseMessage('Image removed')
  async removeImage(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('imageId', ParseUUIDPipe) imageId: string,
  ) {
    await this.products.removeImage(ctx, id, imageId);
    return null;
  }
}

@ApiTags('Catalog: categories & brands')
@Controller()
export class TaxonomyController {
  constructor(private readonly taxonomy: TaxonomyService) {}

  @Get('categories')
  @RequirePermissions(PERMISSIONS.PRODUCTS_READ)
  categories(@CurrentTenant() ctx: TenantContext) {
    return this.taxonomy.listCategories(ctx);
  }

  @Post('categories')
  @RequirePermissions(PERMISSIONS.CATEGORIES_MANAGE)
  @ResponseMessage('Category created')
  createCategory(@CurrentTenant() ctx: TenantContext, @Body() dto: CreateCategoryDto) {
    return this.taxonomy.createCategory(ctx, dto);
  }

  @Patch('categories/:id')
  @RequirePermissions(PERMISSIONS.CATEGORIES_MANAGE)
  @ResponseMessage('Category updated')
  updateCategory(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCategoryDto,
  ) {
    return this.taxonomy.updateCategory(ctx, id, dto);
  }

  @Delete('categories/:id')
  @RequirePermissions(PERMISSIONS.CATEGORIES_MANAGE)
  @ResponseMessage('Category deleted')
  async deleteCategory(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.taxonomy.deleteCategory(ctx, id);
    return null;
  }

  @Get('brands')
  @RequirePermissions(PERMISSIONS.PRODUCTS_READ)
  brands(@CurrentTenant() ctx: TenantContext) {
    return this.taxonomy.listBrands(ctx);
  }

  @Post('brands')
  @RequirePermissions(PERMISSIONS.BRANDS_MANAGE)
  @ResponseMessage('Brand created')
  createBrand(@CurrentTenant() ctx: TenantContext, @Body() dto: CreateBrandDto) {
    return this.taxonomy.createBrand(ctx, dto);
  }

  @Patch('brands/:id')
  @RequirePermissions(PERMISSIONS.BRANDS_MANAGE)
  @ResponseMessage('Brand updated')
  updateBrand(
    @CurrentTenant() ctx: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBrandDto,
  ) {
    return this.taxonomy.updateBrand(ctx, id, dto);
  }

  @Delete('brands/:id')
  @RequirePermissions(PERMISSIONS.BRANDS_MANAGE)
  @ResponseMessage('Brand deleted')
  async deleteBrand(@CurrentTenant() ctx: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    await this.taxonomy.deleteBrand(ctx, id);
    return null;
  }
}
