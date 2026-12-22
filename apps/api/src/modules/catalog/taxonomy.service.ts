import { Injectable } from '@nestjs/common';
import { type BrandDto, type CategoryDto } from '@zylvexa/contracts';
import { slugify } from '@zylvexa/shared-utils';
import { type TenantContext } from '../../common/context/tenant-context';
import { AppException } from '../../common/errors/app.exception';
import { PrismaService } from '../../database/prisma.service';
import { CacheService } from '../../infrastructure/cache/cache.service';
import { AuditService } from '../audit-logs/audit.service';
import { toBrandDto, toCategoryDto } from './catalog.mapper';
import {
  type CreateBrandDto,
  type CreateCategoryDto,
  type UpdateBrandDto,
  type UpdateCategoryDto,
} from './dto/catalog.dto';

/** Categories and brands. */
@Injectable()
export class TaxonomyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly cache: CacheService,
  ) {}

  async listCategories(ctx: TenantContext): Promise<CategoryDto[]> {
    const rows = await this.prisma.category.findMany({
      where: { tenantId: ctx.tenantId },
      orderBy: { name: 'asc' },
    });
    return rows.map(toCategoryDto);
  }

  async createCategory(ctx: TenantContext, dto: CreateCategoryDto): Promise<CategoryDto> {
    if (dto.parentId) await this.assertCategory(ctx, dto.parentId);
    const category = await this.prisma.category.create({
      data: {
        tenantId: ctx.tenantId,
        name: dto.name,
        slug: dto.slug ?? this.slug(dto.name),
        parentId: dto.parentId ?? null,
      },
    });
    await this.changed(ctx, 'category.created', 'category', category.id);
    return toCategoryDto(category);
  }

  async updateCategory(
    ctx: TenantContext,
    id: string,
    dto: UpdateCategoryDto,
  ): Promise<CategoryDto> {
    await this.assertCategory(ctx, id);
    if (dto.parentId) {
      if (dto.parentId === id) throw AppException.badRequest('A category cannot be its own parent');
      await this.assertCategory(ctx, dto.parentId);
      await this.assertNoCycle(ctx, id, dto.parentId);
    }
    const category = await this.prisma.category.update({
      where: { id },
      data: { name: dto.name, slug: dto.slug, parentId: dto.parentId },
    });
    await this.changed(ctx, 'category.updated', 'category', id);
    return toCategoryDto(category);
  }

  async deleteCategory(ctx: TenantContext, id: string): Promise<void> {
    await this.assertCategory(ctx, id);
    const [children, products] = await Promise.all([
      this.prisma.category.count({ where: { tenantId: ctx.tenantId, parentId: id } }),
      this.prisma.product.count({ where: { tenantId: ctx.tenantId, categoryId: id } }),
    ]);
    if (children || products)
      throw AppException.conflict('Category has sub-categories or products');
    await this.prisma.category.delete({ where: { id } });
    await this.changed(ctx, 'category.deleted', 'category', id);
  }

  async listBrands(ctx: TenantContext): Promise<BrandDto[]> {
    const rows = await this.prisma.brand.findMany({
      where: { tenantId: ctx.tenantId },
      orderBy: { name: 'asc' },
    });
    return rows.map(toBrandDto);
  }

  async createBrand(ctx: TenantContext, dto: CreateBrandDto): Promise<BrandDto> {
    const brand = await this.prisma.brand.create({
      data: { tenantId: ctx.tenantId, name: dto.name, slug: dto.slug ?? this.slug(dto.name) },
    });
    await this.changed(ctx, 'brand.created', 'brand', brand.id);
    return toBrandDto(brand);
  }

  async updateBrand(ctx: TenantContext, id: string, dto: UpdateBrandDto): Promise<BrandDto> {
    await this.assertBrand(ctx, id);
    const brand = await this.prisma.brand.update({
      where: { id },
      data: { name: dto.name, slug: dto.slug },
    });
    await this.changed(ctx, 'brand.updated', 'brand', id);
    return toBrandDto(brand);
  }

  async deleteBrand(ctx: TenantContext, id: string): Promise<void> {
    await this.assertBrand(ctx, id);
    if (await this.prisma.product.count({ where: { tenantId: ctx.tenantId, brandId: id } })) {
      throw AppException.conflict('Brand is used by products');
    }
    await this.prisma.brand.delete({ where: { id } });
    await this.changed(ctx, 'brand.deleted', 'brand', id);
  }

  async assertCategory(ctx: TenantContext, id: string) {
    const c = await this.prisma.category.findFirst({ where: { id, tenantId: ctx.tenantId } });
    if (!c) throw AppException.notFound('Category');
    return c;
  }

  async assertBrand(ctx: TenantContext, id: string) {
    const b = await this.prisma.brand.findFirst({ where: { id, tenantId: ctx.tenantId } });
    if (!b) throw AppException.notFound('Brand');
    return b;
  }

  private async assertNoCycle(ctx: TenantContext, id: string, parentId: string) {
    let cursor: string | null = parentId;
    for (let depth = 0; cursor && depth < 50; depth++) {
      if (cursor === id) throw AppException.badRequest('Category hierarchy cannot contain cycles');
      const next: { parentId: string | null } | null = await this.prisma.category.findFirst({
        where: { id: cursor, tenantId: ctx.tenantId },
        select: { parentId: true },
      });
      cursor = next?.parentId ?? null;
    }
  }

  private slug(name: string): string {
    const s = slugify(name, 140);
    if (!s) throw AppException.badRequest('Provide a slug for this name');
    return s;
  }

  private async changed(ctx: TenantContext, action: string, entityType: string, entityId: string) {
    await this.audit.record({ action, entityType, entityId });
    await this.cache.invalidateNamespace(ctx.tenantId, 'catalog');
  }
}
