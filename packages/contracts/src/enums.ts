export const PRODUCT_STATUSES = ['DRAFT', 'ACTIVE', 'INACTIVE', 'ARCHIVED'] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export const MEMBERSHIP_STATUSES = ['ACTIVE', 'SUSPENDED'] as const;
export type MembershipStatus = (typeof MEMBERSHIP_STATUSES)[number];

export const INVENTORY_MOVEMENT_TYPES = [
  'ADJUSTMENT_IN',
  'ADJUSTMENT_OUT',
  'TRANSFER_OUT',
  'TRANSFER_IN',
  'TRANSFER_CANCEL_RETURN',
  'RESERVATION_CONSUMED',
  'RECEIPT',
  'SALE',
  'RETURN',
  'PURCHASE_RETURN',
] as const;
export type InventoryMovementType = (typeof INVENTORY_MOVEMENT_TYPES)[number];

export const ADJUSTMENT_REASONS = [
  'OPENING_BALANCE',
  'STOCK_COUNT',
  'DAMAGE',
  'EXPIRY',
  'THEFT',
  'FOUND',
  'CORRECTION',
  'OTHER',
] as const;
export type AdjustmentReason = (typeof ADJUSTMENT_REASONS)[number];

export const TRANSFER_STATUSES = [
  'DRAFT',
  'IN_TRANSIT',
  'PARTIALLY_RECEIVED',
  'COMPLETED',
  'CANCELLED',
] as const;
export type TransferStatus = (typeof TRANSFER_STATUSES)[number];

export const RESERVATION_STATUSES = ['ACTIVE', 'RELEASED', 'CONSUMED', 'EXPIRED'] as const;
export type ReservationStatus = (typeof RESERVATION_STATUSES)[number];

export const PURCHASE_ORDER_STATUSES = [
  'DRAFT',
  'PENDING_APPROVAL',
  'APPROVED',
  'PARTIALLY_RECEIVED',
  'RECEIVED',
  'CLOSED',
  'CANCELLED',
] as const;
export type PurchaseOrderStatus = (typeof PURCHASE_ORDER_STATUSES)[number];

export const SUPPLIER_RETURN_REASONS = [
  'DAMAGED',
  'WRONG_ITEM',
  'EXPIRED',
  'QUALITY',
  'OVERSTOCK',
  'OTHER',
] as const;
export type SupplierReturnReason = (typeof SUPPLIER_RETURN_REASONS)[number];

export const SUPPLIER_PAYMENT_METHODS = [
  'CASH',
  'BANK_TRANSFER',
  'MOBILE_BANKING',
  'CARD',
  'CHEQUE',
  'OTHER',
] as const;
export type SupplierPaymentMethod = (typeof SUPPLIER_PAYMENT_METHODS)[number];

export const POS_SESSION_STATUSES = ['OPEN', 'CLOSED'] as const;
export type PosSessionStatus = (typeof POS_SESSION_STATUSES)[number];

export const POS_PAYMENT_METHODS = ['CASH', 'CARD', 'MOBILE'] as const;
export type PosPaymentMethod = (typeof POS_PAYMENT_METHODS)[number];

export const POS_CASH_MOVEMENT_TYPES = ['CASH_IN', 'CASH_OUT'] as const;
export type PosCashMovementType = (typeof POS_CASH_MOVEMENT_TYPES)[number];

/** Order lifecycle. Payment and fulfillment status are modeled separately. */
export const ORDER_STATUSES = [
  'PENDING',
  'CONFIRMED',
  'PROCESSING',
  'READY_TO_SHIP',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED',
  'FAILED',
  'RETURNED',
  'PARTIALLY_RETURNED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_PAYMENT_STATUSES = ['UNPAID', 'PAID'] as const;
export type OrderPaymentStatus = (typeof ORDER_PAYMENT_STATUSES)[number];

/** FULFILLED: the goods have left the warehouse. */
export const ORDER_FULFILLMENT_STATUSES = ['UNFULFILLED', 'FULFILLED'] as const;
export type OrderFulfillmentStatus = (typeof ORDER_FULFILLMENT_STATUSES)[number];

export const ORDER_PAYMENT_METHODS = ['CASH_ON_DELIVERY'] as const;
export type OrderPaymentMethod = (typeof ORDER_PAYMENT_METHODS)[number];

export const CUSTOMER_STATUSES = ['ACTIVE', 'DISABLED'] as const;
export type CustomerStatus = (typeof CUSTOMER_STATUSES)[number];

/** Why a cart line cannot be ordered right now. */
export const CART_ISSUES = ['UNAVAILABLE', 'INSUFFICIENT_STOCK'] as const;
export type CartIssue = (typeof CART_ISSUES)[number];
