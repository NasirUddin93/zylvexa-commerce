# Entity relationships (Phases 0–6)

```mermaid
erDiagram
  User ||--o{ Session : has
  Session ||--o{ RefreshToken : rotates
  User ||--o{ UserToken : "verify/reset"
  User ||--o{ TenantMembership : joins
  Tenant ||--o{ TenantMembership : has
  Tenant ||--o{ TenantDomain : has
  Tenant ||--o{ TenantSetting : has
  Tenant ||--o{ Role : defines
  Role ||--o{ RolePermission : grants
  Permission ||--o{ RolePermission : ""
  TenantMembership ||--o{ MembershipRole : has
  TenantMembership ||--o{ MembershipBranch : "scoped to"
  Tenant ||--o{ Invitation : sends
  Tenant ||--o{ Branch : has
  Branch ||--o{ Warehouse : has
  Warehouse ||--o{ WarehouseLocation : has
  Tenant ||--o{ Category : has
  Tenant ||--o{ Brand : has
  Category ||--o{ Product : groups
  Brand ||--o{ Product : brands
  Product ||--o{ ProductVariant : has
  Product ||--o{ ProductImage : has
  ProductVariant ||--o{ InventoryBalance : "stocked as"
  Warehouse ||--o{ InventoryBalance : holds
  InventoryBalance ||--o{ InventoryMovement : "changed by"
  StockAdjustment ||--o{ StockAdjustmentItem : has
  StockTransfer ||--o{ StockTransferItem : has
  ProductVariant ||--o{ StockReservation : reserves
  Tenant ||--o{ Supplier : "buys from"
  Supplier ||--o{ PurchaseOrder : receives
  Supplier ||--o{ SupplierPayment : "paid by"
  Warehouse ||--o{ PurchaseOrder : "delivered to"
  PurchaseOrder ||--o{ PurchaseOrderItem : has
  PurchaseOrder ||--o{ GoodsReceipt : "received as"
  GoodsReceipt ||--o{ GoodsReceiptItem : has
  GoodsReceipt ||--o{ SupplierReturn : "sent back as"
  SupplierReturn ||--o{ SupplierReturnItem : has
  GoodsReceiptItem ||--o{ SupplierReturnItem : returns
  Warehouse ||--o{ PosTerminal : supplies
  PosTerminal ||--o{ PosSession : "opened as"
  PosSession ||--o{ PosSale : records
  PosSession ||--o{ PosCashMovement : records
  PosSale ||--o{ PosSaleItem : has
  PosSale ||--o{ PosPayment : "paid by"
  ProductVariant ||--o{ PosSaleItem : "sold as"
  PosSale ||--o{ PosReturn : "sent back as"
  PosSession ||--o{ PosReturn : "refunds from"
  PosReturn ||--o{ PosReturnItem : has
  PosSaleItem ||--o{ PosReturnItem : returns
  Tenant ||--o| OnlineStoreSettings : "sells online with"
  Warehouse ||--o{ OnlineStoreSettings : supplies
  Tenant ||--o{ Customer : "sells to"
  Customer ||--o{ CustomerSession : has
  Customer ||--o| CustomerPasswordReset : requested
  Customer ||--o{ CustomerAddress : saves
  Customer ||--o| Cart : fills
  Cart ||--o{ CartItem : has
  ProductVariant ||--o{ CartItem : "wanted as"
  Customer ||--o{ Order : places
  Warehouse ||--o{ Order : fulfills
  Order ||--o{ OrderItem : has
  Order ||--|| OrderAddress : "delivered to"
  Order ||--o{ OrderStatusHistory : records
  Order ||--o{ OrderPayment : "paid by"
  Tenant ||--o{ PaymentAccount : "is paid through"
  Order ||--o{ Payment : "is tried to pay with"
  Payment ||--o| OrderPayment : brings
  Payment ||--o{ WebhookEvent : "reported by"
  Order ||--o{ Refund : "gives back"
  OrderPayment ||--o{ Refund : "refunded by"
  Tenant ||--o{ DeliveryZone : "charges by"
  Tenant ||--o{ CourierAccount : "books with"
  Order ||--o{ Shipment : "sent as"
  Shipment ||--o{ ShipmentEvent : records
  Order ||--o{ OrderReturn : "comes back as"
  OrderReturn ||--o{ OrderReturnItem : has
  OrderItem ||--o{ OrderReturnItem : "returned as"
  OrderReturn ||--o{ Refund : "refunded by"
  ProductVariant ||--o{ OrderItem : "ordered as"
  Tenant ||--|| TenantSubscription : "pays for"
  SubscriptionPlan ||--o{ TenantSubscription : "is used by"
  TenantSubscription ||--o{ SubscriptionInvoice : "is billed with"
  SubscriptionPlan ||--o{ SubscriptionInvoice : "sold on"
  SubscriptionInvoice ||--o{ SubscriptionPayment : "paid by"
  Tenant ||--o{ AuditLog : records
  Tenant ||--o{ OutboxEvent : emits
```

Source of truth: `apps/api/prisma/schema.prisma`.
