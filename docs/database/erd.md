# Entity relationships (Phases 0–2)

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
  Tenant ||--o{ AuditLog : records
  Tenant ||--o{ OutboxEvent : emits
```

Source of truth: `apps/api/prisma/schema.prisma`.
