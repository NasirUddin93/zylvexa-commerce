import type {
  AdjustmentReason,
  InventoryMovementType,
  MembershipStatus,
  ProductStatus,
  PurchaseOrderStatus,
  ReservationStatus,
  SupplierPaymentMethod,
  SupplierReturnReason,
  TransferStatus,
} from './enums';
import type { PermissionKey } from './permissions';

/** Monetary values are always serialized as decimal strings with an explicit currency. */
export type DecimalString = string;

export interface AuthTokens {
  accessToken: string;
  accessTokenExpiresIn: number;
  refreshToken: string;
}

export interface UserDto {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
  createdAt: string;
}

export interface TenantSummaryDto {
  id: string;
  name: string;
  slug: string;
  status: string;
  currency: string;
  role: string[];
}

export interface MeDto {
  user: UserDto;
  tenants: TenantSummaryDto[];
  /** Present when the request carried a valid tenant selection. */
  activeTenant: {
    id: string;
    name: string;
    slug: string;
    currency: string;
    permissions: PermissionKey[];
    allBranches: boolean;
    branchIds: string[];
  } | null;
}

export interface MemberDto {
  id: string;
  userId: string;
  email: string;
  name: string;
  status: MembershipStatus;
  allBranches: boolean;
  roles: { id: string; name: string }[];
  branches: { id: string; name: string }[];
  createdAt: string;
}

export interface RoleDto {
  id: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  allBranches: boolean;
  permissions: PermissionKey[];
}

export interface BranchDto {
  id: string;
  name: string;
  code: string;
  phone: string | null;
  address: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface WarehouseDto {
  id: string;
  branchId: string;
  name: string;
  code: string;
  isActive: boolean;
  createdAt: string;
}

export interface CategoryDto {
  id: string;
  parentId: string | null;
  name: string;
  slug: string;
}

export interface BrandDto {
  id: string;
  name: string;
  slug: string;
}

export interface VariantDto {
  id: string;
  productId: string;
  sku: string;
  barcode: string | null;
  name: string;
  price: DecimalString;
  costPrice: DecimalString;
  currency: string;
  lowStockThreshold: number;
  attributes: Record<string, string>;
  isActive: boolean;
}

export interface ProductDto {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  status: ProductStatus;
  taxRate: DecimalString;
  trackInventory: boolean;
  category: CategoryDto | null;
  brand: BrandDto | null;
  variants: VariantDto[];
  images: { id: string; url: string; alt: string | null; position: number }[];
  createdAt: string;
  updatedAt: string;
}

export interface InventoryBalanceDto {
  warehouseId: string;
  warehouseName: string;
  variantId: string;
  sku: string;
  productName: string;
  variantName: string;
  onHand: number;
  reserved: number;
  available: number;
  lowStockThreshold: number;
  isLowStock: boolean;
}

export interface InventoryMovementDto {
  id: string;
  warehouseId: string;
  variantId: string;
  type: InventoryMovementType;
  quantity: number;
  balanceAfter: number;
  referenceType: string | null;
  referenceId: string | null;
  note: string | null;
  actorId: string | null;
  createdAt: string;
}

export interface StockAdjustmentDto {
  id: string;
  warehouseId: string;
  reason: AdjustmentReason;
  note: string | null;
  items: { variantId: string; quantityDelta: number }[];
  createdAt: string;
}

export interface StockTransferDto {
  id: string;
  number: string;
  sourceWarehouseId: string;
  destinationWarehouseId: string;
  status: TransferStatus;
  note: string | null;
  items: { variantId: string; quantity: number; receivedQuantity: number }[];
  createdAt: string;
}

export interface StockReservationDto {
  id: string;
  warehouseId: string;
  variantId: string;
  quantity: number;
  status: ReservationStatus;
  referenceType: string;
  referenceId: string;
  expiresAt: string;
}

export interface SupplierDto {
  id: string;
  name: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  taxNumber: string | null;
  note: string | null;
  isActive: boolean;
  createdAt: string;
}

/** Money fields are decimal strings in `currency`. */
export interface PurchaseTotalsDto {
  currency: string;
  subtotal: string;
  taxTotal: string;
  total: string;
}

export interface PurchaseLineDto {
  variantId: string;
  sku: string;
  productName: string;
  variantName: string;
  quantity: number;
  unitCost: string;
  taxRate: string;
  subtotal: string;
  taxTotal: string;
}

export interface PurchaseOrderDto extends PurchaseTotalsDto {
  id: string;
  number: string;
  supplierId: string;
  supplierName: string;
  warehouseId: string;
  warehouseName: string;
  status: PurchaseOrderStatus;
  /** Calendar date (YYYY-MM-DD). */
  expectedOn: string | null;
  note: string | null;
  createdById: string;
  approvedById: string | null;
  submittedAt: string | null;
  approvedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  items: (PurchaseLineDto & { receivedQuantity: number })[];
}

export interface GoodsReceiptDto extends PurchaseTotalsDto {
  id: string;
  number: string;
  purchaseOrderId: string;
  purchaseOrderNumber: string;
  supplierId: string;
  supplierName: string;
  warehouseId: string;
  warehouseName: string;
  supplierReference: string | null;
  note: string | null;
  receivedById: string;
  createdAt: string;
  items: (PurchaseLineDto & { returnedQuantity: number })[];
}

export interface SupplierReturnDto extends PurchaseTotalsDto {
  id: string;
  number: string;
  goodsReceiptId: string;
  goodsReceiptNumber: string;
  purchaseOrderId: string;
  supplierId: string;
  supplierName: string;
  warehouseId: string;
  warehouseName: string;
  reason: SupplierReturnReason;
  note: string | null;
  createdById: string;
  createdAt: string;
  items: PurchaseLineDto[];
}

export interface SupplierPaymentDto {
  id: string;
  number: string;
  supplierId: string;
  supplierName: string;
  amount: string;
  currency: string;
  method: SupplierPaymentMethod;
  reference: string | null;
  /** Calendar date (YYYY-MM-DD). */
  paidOn: string;
  note: string | null;
  createdById: string;
  createdAt: string;
  /** Set when the payment was cancelled; it then no longer counts towards the balance. */
  voidedAt: string | null;
  voidReason: string | null;
}

/** What the business owes one supplier, including tax. */
export interface SupplierBalanceDto {
  supplierId: string;
  supplierName: string;
  currency: string;
  received: string;
  returned: string;
  paid: string;
  /** received − returned − paid. Negative when the supplier owes the business (an advance). */
  balance: string;
}

/** Received value less returned value, both including tax. */
export interface PurchaseReportRowDto {
  currency: string;
  receiptCount: number;
  returnCount: number;
  received: string;
  returned: string;
  net: string;
}

export interface PurchaseSummaryReportDto {
  totals: PurchaseReportRowDto[];
  bySupplier: (PurchaseReportRowDto & { supplierId: string; supplierName: string })[];
}

/** Values exclude tax. */
export interface PurchaseProductReportRowDto {
  variantId: string;
  sku: string;
  name: string;
  currency: string;
  receivedQuantity: number;
  returnedQuantity: number;
  netQuantity: number;
  netCost: string;
}

export interface AuditLogDto {
  id: string;
  actorId: string | null;
  actorEmail: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: Record<string, unknown>;
  ip: string | null;
  createdAt: string;
}

export interface StorefrontTenantDto {
  id: string;
  name: string;
  slug: string;
  currency: string;
}
