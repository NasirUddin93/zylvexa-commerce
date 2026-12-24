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

/** PAID also covers an order that was paid twice, until the extra money is refunded. */
export const ORDER_PAYMENT_STATUSES = ['UNPAID', 'PAID', 'PARTIALLY_REFUNDED', 'REFUNDED'] as const;
export type OrderPaymentStatus = (typeof ORDER_PAYMENT_STATUSES)[number];

/** FULFILLED: the goods have left the warehouse. */
export const ORDER_FULFILLMENT_STATUSES = ['UNFULFILLED', 'FULFILLED'] as const;
export type OrderFulfillmentStatus = (typeof ORDER_FULFILLMENT_STATUSES)[number];

export const ORDER_PAYMENT_METHODS = ['CASH_ON_DELIVERY', 'ONLINE'] as const;
export type OrderPaymentMethod = (typeof ORDER_PAYMENT_METHODS)[number];

export const PAYMENT_PROVIDERS = ['SSLCOMMERZ'] as const;
export type PaymentProvider = (typeof PAYMENT_PROVIDERS)[number];

/**
 * One attempt to pay online. Only SUCCEEDED is final: money can still arrive for an attempt that
 * FAILED or EXPIRED. REVIEW: the provider reports another amount or currency than was asked for.
 */
export const PAYMENT_STATUSES = ['PENDING', 'SUCCEEDED', 'FAILED', 'EXPIRED', 'REVIEW'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const REFUND_STATUSES = ['PENDING', 'SUCCEEDED', 'FAILED'] as const;
export type RefundStatus = (typeof REFUND_STATUSES)[number];

/** PROVIDER: sent back by the payment provider. MANUAL: staff paid it and record it here. */
export const REFUND_CHANNELS = ['PROVIDER', 'MANUAL'] as const;
export type RefundChannel = (typeof REFUND_CHANNELS)[number];

/** OTHER: another courier or the store's own rider; staff enter the tracking number. */
export const COURIERS = ['STEADFAST', 'OTHER'] as const;
export type Courier = (typeof COURIERS)[number];

/** BOOKING: the courier has not confirmed yet. RETURNED: not delivered, the parcel comes back. */
export const SHIPMENT_STATUSES = [
  'BOOKING',
  'BOOKED',
  'IN_TRANSIT',
  'PARTLY_DELIVERED',
  'DELIVERED',
  'RETURNED',
  'CANCELLED',
  'REFUSED',
] as const;
export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];

/** RECEIVED: the goods are back and were inspected. */
export const ORDER_RETURN_STATUSES = [
  'REQUESTED',
  'APPROVED',
  'REJECTED',
  'RECEIVED',
  'CANCELLED',
] as const;
export type OrderReturnStatus = (typeof ORDER_RETURN_STATUSES)[number];

/** NOT_DELIVERED is for a parcel that came back; customers cannot choose it. */
export const ORDER_RETURN_REASONS = [
  'DAMAGED',
  'WRONG_ITEM',
  'NOT_AS_DESCRIBED',
  'CHANGED_MIND',
  'NOT_DELIVERED',
  'OTHER',
] as const;
export type OrderReturnReason = (typeof ORDER_RETURN_REASONS)[number];

/** Why goods come back to the counter. */
export const POS_RETURN_REASONS = [
  'DAMAGED',
  'WRONG_ITEM',
  'NOT_AS_DESCRIBED',
  'CHANGED_MIND',
  'OTHER',
] as const satisfies readonly OrderReturnReason[];
export type PosReturnReason = (typeof POS_RETURN_REASONS)[number];

export const CUSTOMER_STATUSES = ['ACTIVE', 'DISABLED'] as const;
export type CustomerStatus = (typeof CUSTOMER_STATUSES)[number];

/** Why a cart line cannot be ordered right now. */
export const CART_ISSUES = ['UNAVAILABLE', 'INSUFFICIENT_STOCK'] as const;
export type CartIssue = (typeof CART_ISSUES)[number];

export const SALES_CHANNELS = ['POS', 'ONLINE'] as const;
export type SalesChannel = (typeof SALES_CHANNELS)[number];

/**
 * TRIALING and ACTIVE: everything works. PAST_DUE: everything still works, for a few days.
 * SUSPENDED (not paid) and CANCELLED (ended by the owner): the business can only be viewed.
 */
export const SUBSCRIPTION_STATUSES = [
  'TRIALING',
  'ACTIVE',
  'PAST_DUE',
  'SUSPENDED',
  'CANCELLED',
] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export const BILLING_INTERVALS = ['MONTH', 'YEAR'] as const;
export type BillingInterval = (typeof BILLING_INTERVALS)[number];

/** What a subscription plan limits. */
export const PLAN_LIMITS = ['branches', 'users', 'products', 'domains'] as const;
export type PlanLimit = (typeof PLAN_LIMITS)[number];

export const SUBSCRIPTION_INVOICE_STATUSES = ['OPEN', 'PAID', 'VOID'] as const;
export type SubscriptionInvoiceStatus = (typeof SUBSCRIPTION_INVOICE_STATUSES)[number];

/** NEW: the first period, or a fresh start after it ended. UPGRADE: replaces the running period. */
export const SUBSCRIPTION_INVOICE_KINDS = ['NEW', 'RENEWAL', 'UPGRADE'] as const;
export type SubscriptionInvoiceKind = (typeof SUBSCRIPTION_INVOICE_KINDS)[number];

/**
 * What choosing a plan does. PAY: an invoice that starts it. UPGRADE: an invoice less what is left
 * of the running period. AT_RENEWAL: it changes when the running period ends. KEEP: no change.
 */
export type PlanChange = 'PAY' | 'UPGRADE' | 'AT_RENEWAL' | 'KEEP';
