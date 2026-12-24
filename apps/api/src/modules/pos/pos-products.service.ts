import { Injectable } from '@nestjs/common';
import { type Prisma } from '@prisma/client';
import { type PosProductDto } from '@zylvexa/contracts';
import { type TenantContext } from '../../common/context/tenant-context';
import { Paginated } from '../../common/http/paginated';
import { decimalToString } from '../../common/utils/serialize';
import { PrismaService } from '../../database/prisma.service';
import { InventoryAccessService } from '../inventory/inventory-access.service';
import { type ListPosProductsDto } from './dto/pos.dto';

/** Read-only product lookup for the till: barcode scans and free-text search. */
@Injectable()
export class PosProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: InventoryAccessService,
  ) {}

  async list(ctx: TenantContext, q: ListPosProductsDto): Promise<Paginated<PosProductDto>> {
    const { page, pageSize, skip, take } = q.pagination;
    await this.access.warehouse(ctx, q.warehouseId);
    const search = q.search?.trim();
    const contains = { contains: search, mode: 'insensitive' as const };
    // SKUs are stored in capitals. Ignoring case would be slower, and for a scan read the whole catalog.
    const inSku = { contains: search?.toUpperCase() };
    const where: Prisma.ProductVariantWhereInput = {
      tenantId: ctx.tenantId,
      id: q.variantIds && { in: q.variantIds },
      isActive: true,
      product: { status: 'ACTIVE' },
      AND: [
        q.code ? { OR: [{ barcode: q.code }, { sku: q.code.toUpperCase() }] } : {},
        search ? { OR: [{ name: contains }, { sku: inSku }, { product: { name: contains } }] } : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.productVariant.findMany({
        where,
        include: {
          product: { select: { name: true, taxRate: true, trackInventory: true } },
          balances: {
            where: { warehouseId: q.warehouseId },
            select: { onHand: true, reserved: true },
          },
        },
        orderBy: [{ product: { name: q.sortOrder ?? 'asc' } }, { sku: 'asc' }],
        skip,
        take,
      }),
      this.prisma.productVariant.count({ where }),
    ]);
    const items = rows.map(({ product, balances: [balance], ...v }) => ({
      variantId: v.id,
      sku: v.sku,
      barcode: v.barcode,
      productName: product.name,
      variantName: v.name,
      price: decimalToString(v.price),
      currency: v.currency,
      taxRate: decimalToString(product.taxRate),
      available: product.trackInventory ? (balance ? balance.onHand - balance.reserved : 0) : null,
    }));
    return new Paginated(items, page, pageSize, total);
  }
}
