import type {
  Courier,
  ShipmentStatus,
  OrderReturnReason,
  OrderReturnStatus,
  AdjustmentReason,
  CartIssue,
  CustomerStatus,
  InventoryMovementType,
  MembershipStatus,
  OrderFulfillmentStatus,
  OrderPaymentMethod,
  OrderPaymentStatus,
  OrderStatus,
  PaymentProvider,
  PaymentStatus,
  PosCashMovementType,
  PosPaymentMethod,
  PosSessionStatus,
  ProductStatus,
  PurchaseOrderStatus,
  RefundChannel,
  RefundStatus,
  ReservationStatus,
  SupplierPaymentMethod,
  SupplierReturnReason,
  TransferStatus,
  SalesChannel,
  BillingInterval,
  PlanChange,
  PlanLimit,
  SubscriptionInvoiceKind,
  SubscriptionInvoiceStatus,
  SubscriptionStatus,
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
    subscription: SubscriptionStateDto;
  } | null;
}

export interface SubscriptionStateDto {
  status: SubscriptionStatus;
  /** The end of the trial or of the period that is paid for. */
  periodEnd: string;
  /** From this moment the business can only be viewed, unless it is paid for. */
  readOnlyFrom: string;
}

/** Null: no limit. */
export type PlanLimitsDto = Record<PlanLimit, number | null>;

export interface PlanOfferDto {
  interval: BillingInterval;
  price: DecimalString;
  change: PlanChange;
  /** What is left of the running period, for an UPGRADE. */
  credit: DecimalString;
  /** To pay now. */
  total: DecimalString;
}

export interface SubscriptionPlanDto {
  code: string;
  name: string;
  limits: PlanLimitsDto;
  /** What the business has more of than this plan allows. It cannot be chosen until this is empty. */
  exceeded: PlanLimit[];
  offers: PlanOfferDto[];
}

export interface SubscriptionInvoiceDto {
  id: string;
  number: string;
  status: SubscriptionInvoiceStatus;
  kind: SubscriptionInvoiceKind;
  planName: string;
  interval: BillingInterval;
  price: DecimalString;
  credit: DecimalString;
  /** total = price − credit */
  total: DecimalString;
  currency: string;
  dueAt: string;
  /** Known once it is paid. */
  periodStart: string | null;
  periodEnd: string | null;
  paidAt: string | null;
  /** Name and address of the business when it paid. */
  billedTo: string | null;
  createdAt: string;
}

/** Who the invoices are made out to. The payment provider also asks for it. */
export interface BillingDetailsDto {
  name: string;
  phone: string;
  address: string;
  city: string;
}

export interface SubscriptionDto extends SubscriptionStateDto {
  planCode: string;
  planName: string;
  interval: BillingInterval;
  /** It ends at `periodEnd` and is not renewed. */
  cancelAtPeriodEnd: boolean;
  /** The change that waits for the end of the period. */
  next: { planName: string; interval: BillingInterval } | null;
  /** In force now: the lower limits of the current plan and of a plan that was chosen but not started. */
  limits: PlanLimitsDto;
  /** Pending invitations count as users. */
  usage: Record<PlanLimit, number>;
  currency: string;
  openInvoice: SubscriptionInvoiceDto | null;
  /** PENDING: a payment page is open. REVIEW: money arrived that Zylvexa has to look at. */
  payment: 'NONE' | 'PENDING' | 'REVIEW';
  billingDetails: BillingDetailsDto | null;
  /** Null: the platform takes no online payments. */
  onlinePayment: { isTest: boolean } | null;
  /** How to pay otherwise, in the words of the platform. */
  paymentInstructions: string | null;
  plans: SubscriptionPlanDto[];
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

/** A web address of the business's own for its online store. */
export interface TenantDomainDto {
  id: string;
  domain: string;
  /** Proves ownership in a DNS record; not a secret. */
  verificationToken: string | null;
  /** The store opens at this address only once it is verified. */
  verifiedAt: string | null;
  createdAt: string;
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

/** A shelf or other place inside a warehouse. */
export interface WarehouseLocationDto {
  id: string;
  code: string;
  description: string | null;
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
  /** Null for members who only sell: what the goods cost is not for them. */
  costPrice: DecimalString | null;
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
  sourceWarehouseName: string;
  destinationWarehouseId: string;
  destinationWarehouseName: string;
  status: TransferStatus;
  note: string | null;
  items: {
    variantId: string;
    sku: string;
    productName: string;
    variantName: string;
    quantity: number;
    receivedQuantity: number;
  }[];
  createdAt: string;
  dispatchedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
}

/** A warehouse that goods can be sent to, also one in a branch the member cannot open. */
export interface TransferDestinationDto {
  id: string;
  name: string;
}

export interface StockReservationDto {
  id: string;
  warehouseId: string;
  variantId: string;
  quantity: number;
  status: ReservationStatus;
  referenceType: string;
  referenceId: string;
  /** Null: held until released or consumed. */
  expiresAt: string | null;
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

export interface PosTerminalDto {
  id: string;
  name: string;
  code: string;
  warehouseId: string;
  warehouseName: string;
  branchId: string;
  isActive: boolean;
  /** Who is using the terminal right now. */
  openSession: { id: string; number: string; cashierName: string } | null;
  createdAt: string;
}

export interface PosPaymentTotalDto {
  method: PosPaymentMethod;
  count: number;
  amount: DecimalString;
}

export interface PosSalesTotalsDto {
  saleCount: number;
  subtotal: DecimalString;
  discountTotal: DecimalString;
  taxTotal: DecimalString;
  total: DecimalString;
}

/** Goods taken back and the money given back for them. */
export interface PosReturnTotalsDto {
  returnCount: number;
  total: DecimalString;
  refunds: PosPaymentTotalDto[];
}

export interface PosSessionDto {
  id: string;
  number: string;
  terminalId: string;
  terminalName: string;
  terminalCode: string;
  warehouseId: string;
  warehouseName: string;
  cashierId: string;
  cashierName: string;
  status: PosSessionStatus;
  currency: string;
  openingCash: DecimalString;
  /** The next three are null until the session is closed. */
  expectedCash: DecimalString | null;
  countedCash: DecimalString | null;
  /** counted − expected: negative means cash is missing. */
  cashDifference: DecimalString | null;
  closingNote: string | null;
  closedById: string | null;
  openedAt: string;
  closedAt: string | null;
}

export interface PosCashMovementDto {
  id: string;
  type: PosCashMovementType;
  amount: DecimalString;
  reason: string;
  createdById: string;
  createdAt: string;
}

/** Register summary: live while the session is open, final once it is closed. */
export interface PosSessionSummaryDto {
  session: PosSessionDto;
  sales: PosSalesTotalsDto;
  payments: PosPaymentTotalDto[];
  /** Returns paid from this drawer, also of goods sold in another session. */
  returns: PosReturnTotalsDto;
  cash: {
    opening: DecimalString;
    sales: DecimalString;
    refunds: DecimalString;
    cashIn: DecimalString;
    cashOut: DecimalString;
    expected: DecimalString;
  };
  cashMovements: PosCashMovementDto[];
}

/** A sellable variant as shown on the till. */
export interface PosProductDto {
  variantId: string;
  sku: string;
  barcode: string | null;
  productName: string;
  variantName: string;
  /** Unit price before tax. */
  price: DecimalString;
  currency: string;
  taxRate: DecimalString;
  /** Units that can be sold now; null when stock is not tracked. */
  available: number | null;
}

export interface PosSaleItemDto {
  variantId: string;
  sku: string;
  productName: string;
  variantName: string;
  quantity: number;
  unitPrice: DecimalString;
  taxRate: DecimalString;
  /** quantity × unitPrice, before discount and tax. */
  subtotal: DecimalString;
  discountTotal: DecimalString;
  taxTotal: DecimalString;
  returnedQuantity: number;
}

export interface PosPaymentDto {
  method: PosPaymentMethod;
  amount: DecimalString;
  /** Cash handed over; equals `amount` for other methods. */
  tendered: DecimalString;
  reference: string | null;
}

/** Goods of a sale that came back to the counter. A return is never changed afterwards. */
export interface PosReturnDto {
  id: string;
  number: string;
  /** The session whose drawer paid. */
  sessionId: string;
  reason: OrderReturnReason;
  /** Internal; not on the receipt. */
  note: string | null;
  /** Before tax. */
  netTotal: DecimalString;
  taxTotal: DecimalString;
  total: DecimalString;
  refundMethod: PosPaymentMethod;
  refundReference: string | null;
  createdByName: string;
  createdAt: string;
  items: {
    variantId: string;
    /** Units back in stock. */
    restocked: number;
    /** Units that cannot be sold again. */
    discarded: number;
    total: DecimalString;
  }[];
}

/** total = subtotal − discountTotal + taxTotal. Returns do not change these amounts. */
export interface PosSaleDto {
  id: string;
  number: string;
  sessionId: string;
  sessionNumber: string;
  terminalId: string;
  terminalName: string;
  warehouseId: string;
  cashierId: string;
  cashierName: string;
  currency: string;
  subtotal: DecimalString;
  discountTotal: DecimalString;
  taxTotal: DecimalString;
  total: DecimalString;
  changeDue: DecimalString;
  note: string | null;
  createdAt: string;
  items: PosSaleItemDto[];
  payments: PosPaymentDto[];
  returns: PosReturnDto[];
}

/** Everything needed to print a receipt. */
export interface PosReceiptDto {
  business: { name: string; timezone: string };
  branch: { name: string; address: string | null; phone: string | null };
  sale: PosSaleDto;
}

/** Amounts in different currencies are never added together. */
export interface PosSalesReportDto {
  totals: (PosSalesTotalsDto & {
    currency: string;
    payments: PosPaymentTotalDto[];
    returns: PosReturnTotalsDto;
  })[];
  /** Sessions closed in the period and their combined counted − expected cash. */
  closures: { currency: string; sessionCount: number; cashDifference: DecimalString }[];
}

/**
 * What was sold in a period. A POS sale counts when it is made, an online order when it ships. A
 * failed delivery, goods that come back and refunds count on the day they happen. Only `tax` is tax;
 * the other amounts exclude it, except `refunds`.
 */
export interface SalesFiguresDto {
  currency: string;
  /** POS sales and shipped orders, less failed deliveries. */
  saleCount: number;
  /** Units sold less units returned. */
  quantity: number;
  /** At list price, before discounts. */
  gross: DecimalString;
  discounts: DecimalString;
  /** Goods of returns and of failed deliveries. */
  returns: DecimalString;
  deliveryFees: DecimalString;
  /** Money given back beyond the value of returned goods, e.g. as goodwill. Negative when goods follow later. */
  refunds: DecimalString;
  /** gross − discounts − returns + deliveryFees − refunds */
  revenue: DecimalString;
  /** Cost at the time of sale of the goods that left the stock and did not go back into it. */
  cost: DecimalString;
  /** revenue − cost */
  profit: DecimalString;
  /** Collected for the tax office; not part of the revenue. */
  tax: DecimalString;
  /** Units that were sold without a cost price, which makes the profit look too high. */
  uncostedQuantity: number;
}

/** Amounts in different currencies are never added together. */
export interface SalesReportDto {
  /** Days start and end in this time zone, the one of the business. */
  timezone: string;
  totals: SalesFiguresDto[];
  /** One row per day, month, branch or channel with activity. `key`: YYYY-MM-DD, YYYY-MM, id or name. */
  rows: (SalesFiguresDto & { key: string; label: string })[];
}

/** Without delivery fees and refunds, which belong to no product. */
export interface ProductSalesRowDto {
  variantId: string;
  sku: string;
  name: string;
  currency: string;
  quantity: number;
  revenue: DecimalString;
  cost: DecimalString;
  profit: DecimalString;
}

/** Online customers; POS sales have none. */
export interface CustomerSalesRowDto {
  customerId: string;
  name: string;
  email: string;
  currency: string;
  /** Shipped orders less failed deliveries. */
  orderCount: number;
  quantity: number;
  revenue: DecimalString;
  /** When the last order of the period was shipped. */
  lastOrderAt: string | null;
}

/** Money that came in and went back, whenever the goods moved. */
export interface PaymentReportDto {
  totals: PaymentReportAmountsDto[];
  rows: (PaymentReportAmountsDto & { channel: SalesChannel; method: string })[];
}

export interface PaymentReportAmountsDto {
  currency: string;
  paymentCount: number;
  received: DecimalString;
  refundCount: number;
  refunded: DecimalString;
  net: DecimalString;
}

/** Stock on hand now, at the cost price and the selling price in the catalog. */
export interface StockValueDto {
  currency: string;
  units: number;
  cost: DecimalString;
  /** At selling prices, without tax. */
  retail: DecimalString;
  /** Units without a cost price. */
  uncostedUnits: number;
}

export interface StockValueReportDto {
  totals: StockValueDto[];
  byWarehouse: (StockValueDto & { warehouseId: string; warehouseName: string })[];
  /** Dispatched and not yet received by the other warehouse, so in no warehouse. */
  inTransit: StockValueDto[];
}

export interface StockValueRowDto extends StockValueDto {
  variantId: string;
  sku: string;
  name: string;
  unitCost: DecimalString;
}

/** opening + received + sold + returned + adjusted + transferred = closing. Outgoing is negative. */
export interface StockMovementRowDto {
  variantId: string;
  sku: string;
  name: string;
  opening: number;
  /** From suppliers, less what went back to them. */
  received: number;
  sold: number;
  /** By customers, back into stock. */
  returned: number;
  adjusted: number;
  transferred: number;
  closing: number;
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
  /** False: the store is a catalog only and checkout is refused. May lag a change by a minute. */
  acceptsOrders: boolean;
  /** Null: the store takes cash on delivery only. */
  onlinePayment: { isTest: boolean } | null;
}

/** How a business sells online. */
export interface OnlineStoreSettingsDto {
  acceptsOrders: boolean;
  /** Warehouse that supplies online orders; null until the store is set up. */
  warehouseId: string | null;
  currency: string;
  /** Charge per order, not taxed, for every place without its own zone. */
  deliveryFee: DecimalString;
  deliveryZones: DeliveryZoneDto[];
  /** Days after delivery in which customers can ask to return something; 0 turns this off. */
  returnDays: number;
}

/** Places with their own delivery fee. */
export interface DeliveryZoneDto {
  name: string;
  fee: DecimalString;
  /** Names of cities or districts. */
  areas: string[];
}

/** The business's own account at a courier. The keys are never returned. */
export interface CourierAccountDto {
  courier: Courier;
  isEnabled: boolean;
  hasKeys: boolean;
  /** Why the business cannot use the courier, whatever its settings. */
  unavailable: string | null;
}

/** The business's own merchant account at a payment provider. The password is never returned. */
export interface PaymentAccountDto {
  provider: PaymentProvider;
  isEnabled: boolean;
  /** False: test mode, in which no real money moves. */
  isLive: boolean;
  merchantId: string;
  hasSecret: boolean;
  /** Why the business cannot take online payments, whatever its settings. */
  unavailable: string | null;
}

/** Where to send the shopper to pay; null when the order turns out to be paid already. */
export interface PaymentStartDto {
  redirectUrl: string | null;
}

/** A shopper's account at one store. */
export interface CustomerDto {
  id: string;
  email: string;
  name: string;
  phone: string | null;
  status: CustomerStatus;
  createdAt: string;
}

/**
 * Returned on sign-up and sign-in. The storefront server keeps the token in an httpOnly cookie
 * and sends it as `Authorization: Bearer <token>`.
 */
export interface CustomerSessionDto {
  customer: CustomerDto;
  token: string;
  expiresAt: string;
}

export interface AddressDto {
  recipientName: string;
  phone: string;
  line1: string;
  line2: string | null;
  city: string;
  /** District, state or province. */
  region: string | null;
  postalCode: string | null;
  /** ISO 3166-1 alpha-2, e.g. "BD". */
  countryCode: string;
}

export interface CustomerAddressDto extends AddressDto {
  id: string;
}

/** A line of a cart or an order. */
export interface OrderItemDto {
  variantId: string;
  sku: string;
  productName: string;
  variantName: string;
  quantity: number;
  /** Before tax. */
  unitPrice: DecimalString;
  taxRate: DecimalString;
  /** quantity × unitPrice, before discount and tax. */
  subtotal: DecimalString;
  discountTotal: DecimalString;
  taxTotal: DecimalString;
}

/** total = subtotal − discountTotal + taxTotal + deliveryFee */
export interface OrderTotalsDto {
  currency: string;
  subtotal: DecimalString;
  discountTotal: DecimalString;
  taxTotal: DecimalString;
  deliveryFee: DecimalString;
  total: DecimalString;
}

export interface CartItemDto extends OrderItemDto {
  productSlug: string;
  imageUrl: string | null;
  /** UNAVAILABLE lines are left out of the totals. */
  issue: CartIssue | null;
}

/** Always priced from the catalog at the time of the request. */
export interface CartDto extends OrderTotalsDto {
  items: CartItemDto[];
  /** Not empty: `deliveryFee` and `total` hold only for addresses outside these zones. */
  deliveryZones: DeliveryZoneDto[];
  /** True when the store takes orders, the cart is not empty and no line has an issue. */
  canCheckout: boolean;
}

export interface OrderSummaryDto extends OrderTotalsDto {
  id: string;
  number: string;
  status: OrderStatus;
  paymentStatus: OrderPaymentStatus;
  fulfillmentStatus: OrderFulfillmentStatus;
  paymentMethod: OrderPaymentMethod;
  /** Money sent back so far. */
  refundedTotal: DecimalString;
  /** An unpaid online order must be paid by this time, or it is cancelled soon after. */
  paymentDueAt: string | null;
  /** Written by the customer at checkout. */
  note: string | null;
  createdAt: string;
  items: OrderItemDto[];
  shippingAddress: AddressDto;
}

export interface OrderTimelineEntryDto {
  status: OrderStatus;
  at: string;
}

/** An order as its customer sees it. */
export interface CustomerOrderDto extends OrderSummaryDto {
  timeline: OrderTimelineEntryDto[];
  /** Customers can cancel only until the store confirms the order. */
  canCancel: boolean;
  /** The order can be paid online now. */
  canPay: boolean;
  /** The latest attempt to pay online. */
  payment: { status: PaymentStatus; isTest: boolean } | null;
  shipment: ShipmentTrackingDto | null;
  returns: Omit<OrderReturnDto, 'value' | 'byCustomer'>[];
  /** What the customer can ask to return now. */
  returnable: { variantId: string; quantity: number }[];
}

/** The parcel as customers see it. */
export interface ShipmentTrackingDto {
  courierName: string;
  trackingNumber: string | null;
  trackingUrl: string | null;
}

/** What anyone who knows the order number and phone number may see. */
export interface OrderTrackingDto {
  number: string;
  status: OrderStatus;
  createdAt: string;
  timeline: OrderTimelineEntryDto[];
  shipment: ShipmentTrackingDto | null;
}

/** An order as staff see it. */
export interface OrderDto extends OrderSummaryDto {
  customer: { id: string; name: string; email: string; phone: string | null };
  warehouseId: string;
  warehouseName: string;
  history: {
    fromStatus: OrderStatus | null;
    toStatus: OrderStatus;
    note: string | null;
    /** Staff member; null when the customer or the system did it. */
    changedById: string | null;
    /** Done by the system, e.g. after an online payment. */
    isAutomatic: boolean;
    createdAt: string;
  }[];
  payments: {
    id: string;
    method: OrderPaymentMethod;
    amount: DecimalString;
    reference: string | null;
    /** Staff member who took the cash; null for an online payment. */
    receivedById: string | null;
    /** Paid in test mode: no real money was received. */
    isTest: boolean;
    /** What can still be refunded of this payment. */
    refundable: DecimalString;
    createdAt: string;
  }[];
  /** Attempts to pay online, the latest first. */
  attempts: {
    id: string;
    provider: PaymentProvider;
    status: PaymentStatus;
    isTest: boolean;
    amount: DecimalString;
    /** The provider's name for this attempt, to look it up in their panel. */
    reference: string;
    note: string | null;
    createdAt: string;
  }[];
  refunds: RefundDto[];
  /** The latest first. */
  shipments: ShipmentDto[];
  returns: OrderReturnDto[];
  /** What can still be returned. */
  returnable: { variantId: string; quantity: number }[];
  /** Money received that the order does not need: it was cancelled, or paid twice. */
  refundDue: DecimalString;
}

export interface ShipmentDto extends ShipmentTrackingDto {
  id: string;
  courier: Courier;
  status: ShipmentStatus;
  /** Our name for the parcel, to look it up in the courier's panel. */
  reference: string;
  /** What the courier collects from the customer. */
  codAmount: DecimalString;
  courierStatus: string | null;
  note: string | null;
  /** Staff must look the parcel up at the courier. */
  needsCheck: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ShipmentListItemDto extends ShipmentDto {
  order: { id: string; number: string; status: OrderStatus; currency: string };
  recipient: { name: string; phone: string; city: string };
}

export interface OrderReturnDto {
  id: string;
  number: string;
  status: OrderReturnStatus;
  reason: OrderReturnReason;
  note: string | null;
  /** The store's answer to the customer. */
  reply: string | null;
  byCustomer: boolean;
  items: {
    variantId: string;
    productName: string;
    variantName: string;
    quantity: number;
    /** Put back into stock. */
    restocked: number;
    /** Arrived, but cannot be sold again. */
    discarded: number;
  }[];
  /** Price of the goods with tax, without delivery: what arrived, or what is expected. */
  value: DecimalString;
  createdAt: string;
  receivedAt: string | null;
}

export interface OrderReturnListItemDto extends OrderReturnDto {
  order: { id: string; number: string; currency: string };
  customerName: string;
}

export interface RefundDto {
  id: string;
  orderPaymentId: string;
  orderReturnId: string | null;
  channel: RefundChannel;
  status: RefundStatus;
  amount: DecimalString;
  reason: string;
  reference: string | null;
  /** Why it failed or what to check. */
  note: string | null;
  /** The provider never confirmed it, so staff must look it up and record the result. */
  needsCheck: boolean;
  createdAt: string;
  completedAt: string | null;
}
