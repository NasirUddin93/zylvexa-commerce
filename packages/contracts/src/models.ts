import type {
  AdjustmentReason,
  InventoryMovementType,
  MembershipStatus,
  ProductStatus,
  ReservationStatus,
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
