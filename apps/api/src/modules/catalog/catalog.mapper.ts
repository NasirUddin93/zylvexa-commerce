import {
  type Brand,
  type Category,
  type Product,
  type ProductImage,
  type ProductVariant,
} from '@prisma/client';
import {
  type BrandDto,
  type CategoryDto,
  PERMISSIONS,
  type ProductDto,
  type VariantDto,
} from '@zylvexa/contracts';
import { type TenantContext } from '../../common/context/tenant-context';
import { decimalToString } from '../../common/utils/serialize';

export const productInclude = {
  category: true,
  brand: true,
  variants: { orderBy: { createdAt: 'asc' } },
  images: { orderBy: { position: 'asc' } },
} as const;

export type ProductWithRelations = Product & {
  category: Category | null;
  brand: Brand | null;
  variants: ProductVariant[];
  images: ProductImage[];
};

export const toCategoryDto = (c: Category): CategoryDto => ({
  id: c.id,
  parentId: c.parentId,
  name: c.name,
  slug: c.slug,
});
export const toBrandDto = (b: Brand): BrandDto => ({ id: b.id, name: b.name, slug: b.slug });

const COST_PERMISSIONS = [
  PERMISSIONS.PRODUCTS_CREATE,
  PERMISSIONS.PRODUCTS_UPDATE,
  PERMISSIONS.PURCHASES_READ,
  PERMISSIONS.REPORTS_VIEW,
];

export function toVariantDto(ctx: TenantContext, v: ProductVariant): VariantDto {
  return {
    id: v.id,
    productId: v.productId,
    sku: v.sku,
    barcode: v.barcode,
    name: v.name,
    price: decimalToString(v.price),
    costPrice: COST_PERMISSIONS.some((p) => ctx.permissions.has(p))
      ? decimalToString(v.costPrice)
      : null,
    currency: v.currency,
    lowStockThreshold: v.lowStockThreshold,
    attributes: (v.attributes ?? {}) as Record<string, string>,
    isActive: v.isActive,
  };
}

export function toProductDto(ctx: TenantContext, p: ProductWithRelations): ProductDto {
  return {
    id: p.id,
    name: p.name,
    slug: p.slug,
    description: p.description,
    status: p.status,
    taxRate: decimalToString(p.taxRate),
    trackInventory: p.trackInventory,
    category: p.category ? toCategoryDto(p.category) : null,
    brand: p.brand ? toBrandDto(p.brand) : null,
    variants: p.variants.map((v) => toVariantDto(ctx, v)),
    images: p.images.map((i) => ({ id: i.id, url: i.url, alt: i.alt, position: i.position })),
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  };
}
