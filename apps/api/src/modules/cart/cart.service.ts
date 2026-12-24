import { Injectable } from '@nestjs/common';
import { type CartDto, type CartIssue } from '@zylvexa/contracts';
import { type LineAmounts, priceLine } from '@zylvexa/shared-utils';
import { type CustomerContext } from '../../common/context/customer-context';
import { AppException } from '../../common/errors/app.exception';
import { uuidv7 } from '../../common/utils/uuid';
import { PrismaService, type Tx } from '../../database/prisma.service';
import { type OnlineStore, OnlineStoreService, toZones } from '../storefront/online-store.service';
import { MAX_CART_LINES, type MergeCartDto } from './dto/cart.dto';
import { orderTotals } from './order-totals';

/** A cart line with everything an order copies from the catalog. */
export interface CartLine extends LineAmounts {
  variantId: string;
  sku: string;
  productName: string;
  productSlug: string;
  variantName: string;
  imageUrl: string | null;
  quantity: number;
  unitPrice: string;
  /** Internal: never sent to customers. */
  unitCost: string;
  taxRate: string;
  trackInventory: boolean;
  issue: CartIssue | null;
}

/** Variants a storefront customer can buy. */
const orderable = (tenantId: string, currency: string) =>
  ({ tenantId, currency, isActive: true, product: { status: 'ACTIVE' } }) as const;

/**
 * Customer carts. A cart stores variants and quantities only; names, prices, tax and
 * availability are read from the catalog every time it is shown or checked out.
 */
@Injectable()
export class CartService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stores: OnlineStoreService,
  ) {}

  async get(customer: CustomerContext): Promise<CartDto> {
    const { tenantId, currency } = customer;
    const store = await this.stores.find(tenantId);
    const lines = await this.lines(this.prisma, customer, store);
    const totals = orderTotals(
      lines.filter((l) => l.issue !== 'UNAVAILABLE'),
      store?.deliveryFee.toFixed() ?? '0',
      currency,
    );
    return {
      currency,
      ...totals,
      deliveryZones: store ? toZones(store) : [],
      items: lines.map(({ unitCost: _cost, trackInventory: _tracked, ...line }) => line),
      canCheckout:
        OnlineStoreService.isOpen(store) && lines.length > 0 && lines.every((l) => !l.issue),
    };
  }

  async setItem(customer: CustomerContext, variantId: string, quantity: number): Promise<CartDto> {
    const { tenantId, currency } = customer;
    await this.prisma.transaction(async (tx) => {
      const found = await tx.productVariant.count({
        where: { id: variantId, ...orderable(tenantId, currency) },
      });
      if (found === 0) throw AppException.notFound('Product');
      const cartId = await this.lock(tx, customer);
      await tx.cartItem.upsert({
        where: { cartId_variantId: { cartId, variantId } },
        create: { tenantId, cartId, variantId, quantity },
        update: { quantity },
      });
      await this.assertSize(tx, cartId);
    });
    return this.get(customer);
  }

  /**
   * Adds the cart a visitor filled before signing in. The larger quantity wins, so sending the
   * same cart twice changes nothing. Products that are no longer sold are skipped.
   */
  async merge(customer: CustomerContext, { items }: MergeCartDto): Promise<CartDto> {
    const { tenantId, currency } = customer;
    await this.prisma.transaction(async (tx) => {
      const variants = await tx.productVariant.findMany({
        where: { id: { in: items.map((i) => i.variantId) }, ...orderable(tenantId, currency) },
        select: { id: true },
      });
      const known = new Set(variants.map((v) => v.id));
      const cartId = await this.lock(tx, customer);
      const existing = await tx.cartItem.findMany({ where: { cartId } });
      const current = new Map(existing.map((i) => [i.variantId, i.quantity]));
      for (const { variantId, quantity } of items) {
        if (!known.has(variantId) || quantity <= (current.get(variantId) ?? 0)) continue;
        await tx.cartItem.upsert({
          where: { cartId_variantId: { cartId, variantId } },
          create: { tenantId, cartId, variantId, quantity },
          update: { quantity },
        });
      }
      await this.assertSize(tx, cartId);
    });
    return this.get(customer);
  }

  /** Removes one product, or everything without `variantId`. */
  async remove(customer: CustomerContext, variantId?: string): Promise<CartDto> {
    await this.prisma.transaction(async (tx) => {
      const cartId = await this.lock(tx, customer);
      await tx.cartItem.deleteMany({ where: { cartId, variantId } });
    });
    return this.get(customer);
  }

  /**
   * Locks the cart until the transaction ends and returns its lines, so that two checkouts of
   * one cart run one after the other and the second finds it empty.
   */
  async lockLines(tx: Tx, customer: CustomerContext, store: OnlineStore): Promise<CartLine[]> {
    await this.lock(tx, customer);
    return this.lines(tx, customer, store);
  }

  /** Empties a cart whose lines became an order. */
  async clear(tx: Tx, { tenantId, customerId }: CustomerContext): Promise<void> {
    await tx.cartItem.deleteMany({ where: { tenantId, cart: { customerId } } });
  }

  /** Row-locks the customer's cart, creating it first if needed. */
  private async lock(tx: Tx, { tenantId, customerId }: CustomerContext): Promise<string> {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      INSERT INTO carts (id, tenant_id, customer_id, updated_at)
      VALUES (${uuidv7()}::uuid, ${tenantId}::uuid, ${customerId}::uuid, now())
      ON CONFLICT (tenant_id, customer_id) DO UPDATE SET updated_at = now()
      RETURNING id`;
    return rows[0].id;
  }

  private async assertSize(tx: Tx, cartId: string): Promise<void> {
    if ((await tx.cartItem.count({ where: { cartId } })) > MAX_CART_LINES) {
      throw AppException.badRequest(`A cart can hold up to ${MAX_CART_LINES} different products`);
    }
  }

  private async lines(
    client: Tx | PrismaService,
    { tenantId, customerId, currency }: CustomerContext,
    store: OnlineStore | null,
  ): Promise<CartLine[]> {
    const items = await client.cartItem.findMany({
      where: { tenantId, cart: { customerId } },
      // UUID v7 ids follow the order in which products were added.
      orderBy: { id: 'asc' },
      include: {
        variant: {
          include: {
            product: { include: { images: { orderBy: { position: 'asc' }, take: 1 } } },
            balances: { where: { warehouseId: store?.warehouseId } },
          },
        },
      },
    });
    return items.map(({ variantId, quantity, variant: { product, ...variant } }) => {
      const available = variant.balances.reduce((sum, b) => sum + b.onHand - b.reserved, 0);
      let issue: CartIssue | null = null;
      if (!variant.isActive || product.status !== 'ACTIVE' || variant.currency !== currency) {
        issue = 'UNAVAILABLE';
      } else if (product.trackInventory && available < quantity) {
        issue = 'INSUFFICIENT_STOCK';
      }
      const unitPrice = variant.price.toFixed();
      const taxRate = product.taxRate.toFixed();
      return {
        variantId,
        sku: variant.sku,
        productName: product.name,
        productSlug: product.slug,
        variantName: variant.name,
        imageUrl: product.images[0]?.url ?? null,
        quantity,
        unitPrice,
        unitCost: variant.costPrice.toFixed(),
        taxRate,
        trackInventory: product.trackInventory,
        issue,
        ...priceLine({ unitPrice, quantity, taxRate, discount: '0' }, currency),
      };
    });
  }
}
