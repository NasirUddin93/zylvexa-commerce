# **Zylvexa Commerce — Production-Grade Development Blueprint**

আমার recommendation হলো Zylvexa Commerce-কে শুধু একটি POS বা e-commerce application হিসেবে না বানিয়ে একটি **Multi-Tenant SaaS Commerce & Business Management Platform** হিসেবে develop করা।

তোমার proposed stack ভালো। তবে production-grade করতে হলে শুধু Next.js + NestJS + PostgreSQL + Redis + BullMQ যথেষ্ট নয়। Architecture, security, tenant isolation, inventory consistency, payment reliability, automated testing, deployment এবং observability শুরু থেকেই পরিকল্পনায় রাখতে হবে।

আমরা এমনভাবে project develop করব যেন এটি:

- Multiple businesses / tenants support করে।
- একটি business-এর multiple branches, warehouses এবং users থাকে।
- POS এবং online e-commerce একই inventory ও order system ব্যবহার করে।
- Admin dashboard থেকে সব business operations পরিচালনা করা যায়।
- Customer storefront আলাদা frontend হিসেবে কাজ করে।
- Subscription-based SaaS model support করে।
- Future-এ mobile app, third-party integrations এবং microservices যোগ করা যায়।

**সবচেয়ে গুরুত্বপূর্ণ architectural decision:** শুরুতে microservices নয়। আমরা একটি well-structured NestJS modular monolith তৈরি করব। Production complexity নিয়ন্ত্রণে রেখে পরবর্তীতে প্রয়োজন অনুযায়ী services extract করা যাবে।

# Zylvexa Commerce

## Production-Grade SaaS Commerce & Business Management Platform

**Technical Architecture, Development Roadmap & Engineering Guidelines**

**Project type:** Multi-Tenant SaaS Platform\
**Architecture:** Modular Monolith + Domain-Driven Design\
**Backend:** NestJS + TypeScript\
**Admin Frontend:** Next.js + TypeScript\
**Customer Storefront:** Next.js + TypeScript\
**Database:** PostgreSQL + Prisma ORM\
**Cache & Queue:** Redis + BullMQ\
**Infrastructure:** Docker + Docker Compose + Nginx\
**CI/CD:** GitHub Actions\
**API:** REST API + OpenAPI / Swagger

---

# 1. Product Vision

Zylvexa Commerce will be a centralized business management platform that connects:

1. Point of Sale (POS)
2. E-commerce
3. Inventory Management
4. Warehouse Management
5. Order Management
6. Customer Relationship Management
7. Supplier Management
8. Purchase Management
9. Accounting Integration
10. Reporting & Analytics
11. User & Permission Management
12. SaaS Subscription Management

### Target customers

- Retail shops
- Super shops
- Wholesalers
- Distributors
- E-commerce businesses
- Multi-branch businesses
- Small and medium enterprises

### Business model

Zylvexa will operate as a SaaS platform.

Example:

- Business A subscribes to Zylvexa.
- Business A creates multiple branches.
- Business A adds employees.
- Business A manages its products and inventory.
- Business A sells products through POS and online stores.
- Business B independently operates its own business.
- Both businesses use the same platform without accessing each other's data.

---

# 2. High-Level Architecture

```
                         CUSTOMERS
                             |
                    Next.js Storefront
                             |
                             |
ADMIN USERS ---------- NestJS API ---------- POS CLIENT
                             |
                   MODULAR MONOLITH
                             |
       +---------------------+----------------------+
       |                     |                      |
   AUTH MODULE          CATALOG MODULE          ORDER MODULE
       |                     |                      |
   USER MODULE          INVENTORY MODULE         PAYMENT MODULE
       |                     |                      |
   TENANT MODULE        WAREHOUSE MODULE         SHIPPING MODULE
       |                     |                      |
       +---------------------+----------------------+
                             |
                    APPLICATION LAYER
                             |
          +------------------+------------------+
          |                  |                  |
      PostgreSQL           Redis             BullMQ
          |                  |                  |
      Main Data            Cache          Background Jobs
                             |
                    EXTERNAL SERVICES
                             |
              Payment / SMS / Email / Shipping
```

### Architecture principles

- Modular monolith initially.
- Strict separation of business domains.
- Domain-driven design where it adds value.
- SOLID principles.
- Dependency injection.
- DTO validation.
- Centralized exception handling.
- Database transactions for critical operations.
- Event-driven background processing.
- API versioning.
- Tenant-level data isolation.
- Automated tests before deployment.

**Important:** Do not create separate microservices for every module initially. A single well-structured NestJS application is easier to develop, deploy, debug and maintain at this stage.

---

# 3. Technology Stack

## 3.1 Backend

| Technology      | Purpose                    |
| --------------- | -------------------------- |
| NestJS          | Backend framework          |
| TypeScript      | Programming language       |
| Node.js LTS     | Runtime                    |
| Prisma          | ORM and migrations         |
| PostgreSQL      | Primary database           |
| Redis           | Cache and coordination     |
| BullMQ          | Background processing      |
| Passport        | Authentication strategies  |
| JWT             | Access and refresh tokens  |
| Argon2id        | Password hashing           |
| class-validator | Request validation         |
| Swagger         | API documentation          |
| Pino            | Structured logging         |
| Jest            | Unit and integration tests |
| Supertest       | HTTP API tests             |

## 3.2 Admin dashboard

- Next.js App Router
- TypeScript
- Tailwind CSS
- shadcn/ui
- TanStack Query
- React Hook Form
- Zod
- Zustand where client state is necessary
- Recharts for analytics

## 3.3 Customer storefront

- Next.js App Router
- TypeScript
- Tailwind CSS
- Server Components
- SEO metadata
- Product structured data
- Shopping cart
- Checkout
- Customer accounts
- Order tracking

## 3.4 Infrastructure

| Technology                | Responsibility                |
| ------------------------- | ----------------------------- |
| Docker                    | Application containers        |
| Docker Compose            | Deployment orchestration      |
| Nginx                     | Reverse proxy                 |
| GitHub Actions            | CI/CD                         |
| GitHub Container Registry | Image storage                 |
| Let's Encrypt             | TLS certificates              |
| Sentry                    | Error tracking                |
| OpenTelemetry             | Distributed tracing readiness |
| Prometheus + Grafana      | Metrics and monitoring        |
| Uptime monitoring         | Availability checks           |

---

# 4. Repository Structure

I recommend a pnpm workspace monorepo for the initial platform.

```
zylvexa-commerce/
│
├── apps/
│   ├── api/
│   │   ├── src/
│   │   │   ├── common/
│   │   │   ├── config/
│   │   │   ├── database/
│   │   │   ├── infrastructure/
│   │   │   ├── modules/
│   │   │   │   ├── auth/
│   │   │   │   ├── tenants/
│   │   │   │   ├── users/
│   │   │   │   ├── roles/
│   │   │   │   ├── branches/
│   │   │   │   ├── catalog/
│   │   │   │   ├── inventory/
│   │   │   │   ├── warehouses/
│   │   │   │   ├── suppliers/
│   │   │   │   ├── purchases/
│   │   │   │   ├── customers/
│   │   │   │   ├── carts/
│   │   │   │   ├── orders/
│   │   │   │   ├── payments/
│   │   │   │   ├── shipping/
│   │   │   │   ├── pos/
│   │   │   │   ├── returns/
│   │   │   │   ├── promotions/
│   │   │   │   ├── notifications/
│   │   │   │   ├── reports/
│   │   │   │   ├── subscriptions/
│   │   │   │   └── audit-logs/
│   │   │   ├── app.module.ts
│   │   │   └── main.ts
│   │   ├── prisma/
│   │   ├── test/
│   │   ├── Dockerfile
│   │   └── package.json
│   │
│   ├── admin/
│   │   ├── app/
│   │   ├── components/
│   │   ├── features/
│   │   ├── hooks/
│   │   ├── lib/
│   │   ├── services/
│   │   └── package.json
│   │
│   └── storefront/
│       ├── app/
│       ├── components/
│       ├── features/
│       ├── lib/
│       ├── services/
│       └── package.json
│
├── packages/
│   ├── contracts/
│   ├── typescript-config/
│   ├── eslint-config/
│   ├── ui/
│   └── shared-utils/
│
├── infrastructure/
│   ├── docker/
│   ├── nginx/
│   ├── monitoring/
│   └── scripts/
│
├── docs/
│   ├── architecture/
│   ├── database/
│   ├── api/
│   ├── security/
│   ├── deployment/
│   └── decisions/
│
├── .github/
│   └── workflows/
│
├── docker-compose.yml
├── pnpm-workspace.yaml
├── package.json
└── README.md
```

### Repository rules

- Keep backend and frontend dependencies independent.
- Share only genuinely reusable TypeScript contracts and UI components.
- Never import backend database models into the frontend.
- Never share server-side secrets through shared packages.
- Generate API clients from OpenAPI where practical.
- Use workspace dependency boundaries and lint rules.

---

# 5. Multi-Tenant Architecture

This is one of the most important parts of Zylvexa.

## 5.1 Tenant hierarchy

```
Zylvexa Platform
│
├── Tenant A
│   ├── Owner
│   ├── Users
│   ├── Branch 1
│   │   ├── Warehouse
│   │   └── POS Terminal
│   ├── Branch 2
│   │   ├── Warehouse
│   │   └── POS Terminal
│   ├── Products
│   ├── Customers
│   └── Orders
│
└── Tenant B
    ├── Owner
    ├── Users
    ├── Branch 1
    ├── Products
    └── Orders
```

## 5.2 Database strategy

Start with:

**Shared PostgreSQL database + shared schema + tenant_id.**

Most tenant-owned business tables must have a `tenant_id`.

Example:

```
products
--------
id
tenant_id
category_id
name
sku
price
status
created_at
updated_at
```

Use composite constraints and indexes:

```
CREATE UNIQUE INDEX products_tenant_sku_unique
ON products (tenant_id, sku);
```

For tenant-owned relationships, use composite foreign keys where appropriate, so a product from one tenant cannot accidentally be connected to another tenant's order.

## 5.3 Tenant isolation requirements

Every tenant-scoped operation must enforce:

1. Authenticated user identity.
2. Active tenant membership.
3. Tenant access authorization.
4. Branch access where relevant.
5. Tenant-scoped database queries.
6. Tenant-scoped cache keys.
7. Tenant-scoped background jobs.
8. Tenant-scoped file access.
9. Tenant-scoped exports and reports.

Never trust a `tenant_id` supplied directly by a browser.

Resolve tenant context from the authenticated membership and a validated tenant selection.

Consider PostgreSQL Row-Level Security as an additional defense-in-depth layer. If used with connection pooling, carefully configure transaction-scoped tenant context and reset it reliably.

---

# 6. Database Architecture

Use PostgreSQL as the primary source of truth.

## 6.1 Core tables

### Platform & tenancy

- tenants
- tenant_domains
- tenant_settings
- tenant_subscriptions
- subscription_plans
- subscription_invoices
- users
- tenant_memberships
- roles
- permissions
- role_permissions
- membership_roles
- branches
- warehouses
- warehouse_locations

### Product catalog

- products
- product_variants
- product_categories
- product_brands
- product_attributes
- product_attribute_values
- product_images
- product_prices
- product_units
- product_barcodes
- product_tax_rules

### Inventory

- inventory_balances
- inventory_movements
- stock_reservations
- stock_adjustments
- stock_transfers
- stock_transfer_items
- stock_counts
- stock_count_items
- inventory_lots

### Purchasing

- suppliers
- purchase_orders
- purchase_order_items
- goods_receipts
- goods_receipt_items
- supplier_payments

### Customers

- customers
- customer_addresses
- customer_groups
- customer_ledger_entries

### Commerce

- carts
- cart_items
- orders
- order_items
- order_addresses
- order_status_history
- payments
- payment_transactions
- refunds
- shipments
- shipment_items
- returns
- return_items
- coupons
- promotions

### POS

- pos_terminals
- pos_sessions
- pos_sales
- pos_sale_items
- cash_movements
- cash_register_closures

### Audit & operations

- audit_logs
- idempotency_keys
- outbox_events
- webhook_events
- notification_logs
- export_jobs

## 6.2 Database engineering rules

- Use UUIDs or UUIDv7 for entity identifiers.
- Use `Decimal`/PostgreSQL `NUMERIC` for financial values, never floating-point arithmetic.
- Store monetary currency explicitly.
- Store timestamps in UTC.
- Use appropriate indexes for frequent filtering and joins.
- Use database constraints for critical invariants.
- Add `created_at` and `updated_at` consistently.
- Use soft deletion selectively, not for every table.
- Preserve financial and inventory history.
- Use migrations for every schema change.
- Avoid raw SQL unless justified and parameterized.
- Use transactions for multi-step business operations.

### Important financial design

Store monetary amounts with explicit currency and precision. Do not assume every currency uses two decimal places.

Use immutable financial transaction records. Never silently rewrite historical paid invoices or completed payment records.

---

# 7. Backend Module Development Guidelines

Every major NestJS module should have clear responsibilities.

Example:

```
inventory/
│
├── inventory.module.ts
├── inventory.controller.ts
├── inventory.service.ts
├── inventory.repository.ts
├── dto/
│   ├── adjust-stock.dto.ts
│   └── transfer-stock.dto.ts
├── entities/
├── events/
├── policies/
└── inventory.spec.ts
```

A module should not become a collection of unrelated business functions.

## Module implementation order

### Module 1 — Authentication

Features:

- Registration
- Login
- Logout
- Refresh tokens
- Forgot password
- Reset password
- Email verification
- Session management
- Multi-device login
- Token revocation
- Account lockout policies

Security:

- Argon2id password hashing.
- Short-lived access tokens.
- Rotating refresh tokens.
- Secure refresh-token storage.
- Refresh-token reuse detection.
- Rate limiting.
- Secure cookie configuration where applicable.

### Module 2 — Tenant & Membership

Features:

- Create business.
- Select active business.
- Invite employees.
- Accept invitations.
- Suspend membership.
- Manage branch access.
- Business profile.
- Tenant settings.

### Module 3 — RBAC

Example roles:

| Role              | Permissions                   |
| ----------------- | ----------------------------- |
| Owner             | All business permissions      |
| Admin             | Business management           |
| Manager           | Branch operations             |
| Cashier           | POS operations                |
| Inventory Manager | Stock operations              |
| Accountant        | Financial reports             |
| Sales Staff       | Sales and customer operations |

Use granular permissions, for example:

- `products.read`
- `products.create`
- `products.update`
- `products.delete`
- `inventory.adjust`
- `orders.refund`
- `reports.view`
- `users.invite`

Do not rely exclusively on role names in controllers. Check explicit permissions and resource scope.

### Module 4 — Branch & Warehouse

Features:

- Multiple branches.
- Multiple warehouses.
- Branch-specific employees.
- Warehouse access permissions.
- Warehouse transfer.
- Branch-specific inventory.
- Stock location management.

### Module 5 — Product Catalog

Features:

- Product CRUD.
- Categories.
- Brands.
- Variants.
- Attributes.
- SKU.
- Barcode.
- Product images.
- Cost price.
- Selling price.
- Tax configuration.
- Active/inactive status.
- Product import/export.

### Module 6 — Inventory

Features:

- Stock in.
- Stock out.
- Stock adjustment.
- Stock transfer.
- Stock reservation.
- Stock release.
- Stock count.
- Low-stock notifications.
- Inventory history.
- Batch and expiry tracking where required.

**Critical rule:** Inventory must have an immutable movement ledger. `inventory_balances` is a fast current-state projection; `inventory_movements` records the history.

For every stock change, update the ledger and balance within the same database transaction.

### Module 7 — Suppliers & Purchasing

Features:

- Supplier management.
- Purchase orders.
- Purchase approval.
- Goods receiving.
- Partial receiving.
- Supplier returns.
- Supplier payments.
- Purchase reports.

### Module 8 — Customer Management

Features:

- Customer registration.
- Customer profiles.
- Addresses.
- Customer groups.
- Purchase history.
- Customer ledger.
- Loyalty points, later.

### Module 9 — Cart & Checkout

Features:

- Shopping cart.
- Quantity updates.
- Product availability validation.
- Price validation.
- Coupon validation.
- Delivery calculation.
- Tax calculation.
- Checkout.

Never trust prices, discounts, tax or stock quantities supplied by the browser. Recalculate on the server.

### Module 10 — Order Management

Features:

- Order creation.
- Order number generation.
- Order status tracking.
- Payment status.
- Fulfillment status.
- Order cancellation.
- Order history.
- Invoice generation.

Suggested lifecycle:

```
PENDING
   |
   v
CONFIRMED
   |
   v
PROCESSING
   |
   v
READY_TO_SHIP
   |
   v
SHIPPED
   |
   v
DELIVERED
```

Alternative terminal states:

- CANCELLED
- FAILED
- RETURNED
- PARTIALLY_RETURNED

Payment, fulfillment and refund status should be modeled separately from the overall order status.

### Module 11 — Payment

Features:

- Cash payment.
- Card payment.
- Mobile financial services.
- Payment gateway integration.
- Partial payment where supported.
- Refund.
- Payment reconciliation.
- Transaction history.
- Gateway webhook handling.

For Bangladesh, plan adapters for providers such as SSLCommerz and bKash, subject to merchant eligibility and their current integration requirements.

Critical requirements:

- Idempotent payment initiation.
- Verify gateway callbacks server-side.
- Validate webhook signatures or equivalent provider verification.
- Prevent duplicate payment processing.
- Record raw webhook event metadata safely.
- Reconcile payment status with provider records.
- Never mark an order paid solely because the browser redirects to a success page.

### Module 12 — Shipping

Features:

- Shipping zones.
- Delivery charges.
- Courier integration.
- Tracking numbers.
- Shipment status.
- Delivery confirmation.
- Failed delivery.
- Return shipment.

Use provider adapters so courier integrations do not leak into order business logic.

### Module 13 — POS

Features:

- POS terminal registration.
- Cashier login.
- Open/close register.
- Product barcode scanning.
- Fast product search.
- Cart management.
- Discounts.
- Tax.
- Multiple payment methods.
- Receipt printing.
- Hold/resume sale.
- Cash in/out.
- Daily sales summary.
- Returns.

For concurrent sales, prevent overselling using transactional stock reservation or atomic conditional stock updates.

### Module 14 — Returns & Refunds

Features:

- Full return.
- Partial return.
- Return reason.
- Return approval.
- Restocking rules.
- Refund initiation.
- Refund status.
- Return history.

Never automatically restock every returned item. Inspect and apply the appropriate stock disposition.

### Module 15 — Notifications

Channels:

- Email.
- SMS.
- In-app notifications.
- Webhook notifications.

Use BullMQ for asynchronous delivery, retries and dead-letter handling.

### Module 16 — Reports & Analytics

Initial reports:

- Daily sales.
- Monthly sales.
- Profit and loss.
- Inventory valuation.
- Stock movement.
- Low stock.
- Best-selling products.
- Branch performance.
- Customer purchase history.
- Purchase reports.
- Payment reports.

Make report calculations consistent with financial and inventory ledgers. For large reports, use background jobs and downloadable exports.

### Module 17 — SaaS Subscription

Features:

- Subscription plans.
- Free trial.
- Monthly/yearly billing.
- Subscription status.
- Feature limits.
- Branch limits.
- User limits.
- Product limits.
- Subscription invoices.
- Upgrade/downgrade.
- Grace period.
- Suspension and cancellation.

Enforce subscription entitlements in backend services, not just by hiding frontend buttons.

---

# 8. Critical Business Workflows

These workflows need special engineering attention.

## 8.1 Online order workflow

```
Customer
   |
Browse Products
   |
Add to Cart
   |
Checkout Request
   |
Validate Tenant / Price / Stock
   |
Create Pending Order
   |
Reserve Inventory
   |
Initiate Payment
   |
Verify Payment
   |
Confirm Order
   |
Publish Order Event
   |
Warehouse Fulfillment
   |
Ship Order
   |
Deliver Order
```

Use a database transaction for order creation and stock reservation. Use an outbox event to reliably publish events after the transaction commits.

If payment fails or expires, release stock reservations according to the defined expiry policy.

## 8.2 POS sale workflow

```
Cashier Login
     |
Open POS Session
     |
Scan Products
     |
Validate Prices and Stock
     |
Calculate Total
     |
Accept Payment
     |
Commit Sale Transaction
     |
Record Inventory Movement
     |
Generate Receipt
     |
Close POS Session
```

For a cash sale, payment, sale creation and inventory deduction must be consistent.

For external payments, use a payment state machine instead of assuming an external gateway can participate in a PostgreSQL transaction.

## 8.3 Inventory transfer workflow

```
Source Warehouse
       |
Create Transfer
       |
Reserve / Deduct Source Stock
       |
Transfer In Transit
       |
Receive at Destination
       |
Update Destination Stock
       |
Complete Transfer
```

Support partial receiving, discrepancies and cancellation with compensating movements.

---

# 9. API Design Standards

Use REST API with versioning.

Base URL:

```
https://api.zylvexa.com/api/v1
```

Examples:

```
POST   /auth/register
POST   /auth/login
POST   /auth/refresh
POST   /auth/logout

GET    /tenants
POST   /tenants
GET    /tenants/:tenantId

GET    /products
POST   /products
GET    /products/:id
PATCH  /products/:id
DELETE /products/:id

GET    /inventory/balances
POST   /inventory/adjustments
POST   /inventory/transfers

GET    /orders
POST   /orders
GET    /orders/:id
POST   /orders/:id/cancel

POST   /payments/initiate
GET    /payments/:id
POST   /webhooks/payments/:provider
```

### API conventions

- Consistent JSON response format.
- Consistent error codes.
- DTO validation.
- Pagination.
- Filtering.
- Sorting.
- Search.
- API versioning.
- OpenAPI documentation.
- Rate limiting.
- Idempotency keys for sensitive write operations.

Example response:

```
{
  "success": true,
  "message": "Product created successfully",
  "data": {
    "id": "product-uuid",
    "name": "Example Product",
    "sku": "ZYL-001"
  },
  "meta": null
}
```

Example error:

```
{
  "success": false,
  "message": "Validation failed",
  "error": {
    "code": "VALIDATION_ERROR",
    "details": []
  }
}
```

Do not expose stack traces, database errors or internal implementation details in production responses.

---

# 10. Redis & BullMQ Architecture

Redis should not become the primary source of business truth.

## Redis responsibilities

- Cache frequently requested data.
- Rate-limiting counters.
- Distributed coordination where justified.
- Short-lived sessions or token metadata if needed.
- Queue infrastructure.

Cache key examples:

```
tenant:{tenantId}:products:{page}:{filterHash}
tenant:{tenantId}:inventory:{warehouseId}:{productId}
tenant:{tenantId}:settings
```

## BullMQ queues

```
email-queue
sms-queue
notification-queue
order-processing-queue
payment-reconciliation-queue
inventory-alert-queue
report-generation-queue
export-queue
webhook-delivery-queue
```

### Queue engineering rules

- Jobs must be idempotent.
- Configure retry limits and exponential backoff.
- Handle permanent failures separately.
- Use dead-letter workflows.
- Set job retention policies.
- Monitor queue latency and failed jobs.
- Avoid placing sensitive payment data in job payloads.
- Store critical event intent in PostgreSQL using an outbox pattern.

Do not use background jobs for operations that must be immediately consistent with a user-facing transaction.

---

# 11. Security Architecture

Security must be part of the initial implementation.

## Authentication

- Argon2id password hashing.
- Short-lived access tokens.
- Rotating refresh tokens.
- Refresh-token reuse detection.
- Secure cookies where appropriate.
- Session revocation.
- Optional MFA.
- Login throttling.

## Authorization

- RBAC.
- Permission-based authorization.
- Tenant isolation.
- Branch-level authorization.
- Resource ownership checks.

## API security

- Helmet security headers.
- Strict CORS allowlist.
- DTO validation.
- SQL injection protection through parameterized ORM operations.
- XSS protection through safe rendering and input handling.
- CSRF protection when cookie-based authentication requires it.
- Rate limiting.
- Request size limits.
- Upload file validation.
- Secure secret management.

## Payment security

- Never store CVV.
- Avoid storing card details.
- Use hosted/tokenized payment solutions.
- Verify payment server-side.
- Verify provider webhook authenticity.
- Maintain immutable payment transaction history.

## Operational security

- Non-root containers.
- Restricted database access.
- TLS.
- Firewall.
- Regular security updates.
- Secrets outside source control.
- Backup encryption.
- Audit logging.
- Dependency vulnerability scanning.

---

# 12. Frontend Architecture

## Admin dashboard

Main navigation:

```
Dashboard
│
├── Overview
├── POS
├── Products
├── Categories
├── Inventory
├── Warehouses
├── Branches
├── Purchases
├── Suppliers
├── Customers
├── Orders
├── Payments
├── Shipping
├── Returns
├── Reports
├── Employees
├── Roles & Permissions
├── Settings
└── Subscription
```

### Admin engineering requirements

- Feature-based architecture.
- Reusable components.
- Permission-aware navigation.
- Server-side authorization where applicable.
- API error handling.
- Form validation.
- Pagination.
- Loading and empty states.
- Responsive layout.
- Accessibility.
- Optimistic updates only where safe.
- Consistent query invalidation.

## Customer storefront

Pages:

```
/
├── /products
├── /products/[slug]
├── /categories/[slug]
├── /search
├── /cart
├── /checkout
├── /login
├── /register
├── /account
├── /account/orders
└── /track-order
```

Each tenant storefront should resolve its business identity through a validated custom domain or subdomain.

Examples:

```
shop-a.zylvexa.com
shop-b.zylvexa.com
```

For production custom domains, verify domain ownership and prevent domain takeover. Never resolve a tenant using an untrusted arbitrary Host header without validation.

---

# 13. Testing Strategy

Testing is not optional.

## Unit testing

Test:

- Services.
- Business calculations.
- Permission policies.
- Pricing rules.
- Inventory logic.
- Order state transitions.
- Subscription entitlements.

## Integration testing

Test:

- PostgreSQL repositories.
- Database transactions.
- Redis integration.
- BullMQ processing.
- Payment provider adapters.
- Webhook processing.

## E2E testing

Test complete workflows:

1. Tenant registration.
2. Employee invitation.
3. Product creation.
4. Stock receiving.
5. POS sale.
6. Online checkout.
7. Payment verification.
8. Order fulfillment.
9. Return and refund.
10. Subscription upgrade.

## Multi-tenant security testing

Explicitly test:

- Tenant A cannot read Tenant B products.
- Tenant A cannot update Tenant B orders.
- A branch user cannot access an unauthorized branch.
- A cashier cannot issue an unauthorized refund.
- Background jobs cannot process another tenant's data accidentally.

## Performance testing

Use k6 or an equivalent load-testing tool.

Test:

- Login throughput.
- Product listing.
- Product search.
- Checkout.
- Concurrent POS sales.
- Inventory contention.
- Reporting queries.

Define actual capacity targets before claiming the platform is scalable.

---

# 14. DevOps & Deployment Architecture

Initial production deployment:

```
                  INTERNET
                     |
                  NGINX
                     |
          +----------+----------+
          |                     |
     ADMIN FRONTEND        STOREFRONT
      Next.js              Next.js
          |                     |
          +----------+----------+
                     |
                 NESTJS API
                     |
          +----------+----------+
          |                     |
      PostgreSQL              Redis
                                |
                             BullMQ
                                |
                         Worker Process
```

Run workers as separate processes using the same backend codebase.

### Docker services

```
api
worker
admin
storefront
postgres
redis
nginx
```

Production should also have:

- Persistent PostgreSQL storage.
- Persistent Redis storage where required by the queue durability strategy.
- Database backup storage.
- Centralized logs.
- Monitoring.
- Health checks.
- TLS.
- Resource limits.

### Deployment principles

- Separate development, staging and production.
- Build immutable Docker images.
- Use versioned image tags.
- Deploy using GitHub Actions.
- Run migrations as a controlled release step.
- Avoid destructive schema migrations.
- Keep the previous image available for rollback.
- Test migrations before production.
- Never use development databases in production.
- Never expose PostgreSQL or Redis publicly.

### Database backup policy

Recommended starting policy:

- Automated daily full backups.
- Continuous WAL archiving where practical.
- Encrypted off-site backup storage.
- Backup retention policy.
- Regular restore drills.
- Documented recovery procedure.

Define Recovery Point Objective (RPO) and Recovery Time Objective (RTO) based on business requirements.

---

# 15. Monitoring & Observability

A production system must be diagnosable.

Monitor:

### Application

- HTTP request rate.
- API latency.
- Error rate.
- Failed authentication.
- Unhandled exceptions.
- Database connection usage.

### Database

- Slow queries.
- Connection pool saturation.
- Lock contention.
- Replication status if applicable.
- Database size.
- Backup status.

### Redis & queues

- Redis memory.
- Queue waiting jobs.
- Queue processing latency.
- Failed jobs.
- Retry counts.
- Worker health.

### Business operations

- Failed payments.
- Orders stuck in processing.
- Inventory reservation expiry.
- Unreconciled payments.
- Failed shipments.

Use structured logs with correlation IDs, tenant IDs and actor IDs where safe. Never log passwords, access tokens, payment secrets or sensitive customer data.

---

# 16. Development Phases & Milestones

Develop in controlled phases. Do not start all modules simultaneously.

## Phase 0 — Project foundation

Deliverables:

- Repository setup.
- pnpm workspace.
- TypeScript configuration.
- ESLint and Prettier.
- Docker Compose.
- Environment validation.
- CI pipeline.
- PostgreSQL.
- Redis.
- NestJS health endpoint.
- Next.js admin shell.
- Next.js storefront shell.

**Acceptance criteria:** All applications run locally, CI passes and staging can be deployed.

## Phase 1 — SaaS foundation

Deliverables:

- Authentication.
- Tenant creation.
- Tenant memberships.
- Roles.
- Permissions.
- Branch management.
- Tenant isolation.
- Audit logs.

**Acceptance criteria:** Two tenants can operate independently with verified cross-tenant access protection.

## Phase 2 — Product & inventory

Deliverables:

- Product catalog.
- Variants.
- Categories.
- Warehouse.
- Stock balances.
- Inventory movement ledger.
- Stock adjustments.
- Stock transfers.
- Stock reservations.

**Acceptance criteria:** Stock changes are transactionally consistent and auditable.

## Phase 3 — Purchasing

Deliverables:

- Supplier management.
- Purchase orders.
- Goods receiving.
- Supplier returns.
- Purchase reports.

**Acceptance criteria:** Receiving a purchase increases the correct warehouse inventory and creates traceable movements.

## Phase 4 — POS

Deliverables:

- POS terminals.
- Cashier sessions.
- Product barcode search.
- Sales.
- Payments.
- Receipts.
- Register closing.
- Cash reconciliation.

**Acceptance criteria:** Concurrent sales cannot cause overselling or inconsistent stock.

## Phase 5 — E-commerce

Deliverables:

- Tenant storefront resolution.
- SEO-friendly catalog.
- Customer accounts.
- Cart.
- Checkout.
- Orders.
- Stock reservations.
- Order tracking.

**Acceptance criteria:** Customer can complete an online order and see accurate order status.

## Phase 6 — Payment & shipping

Deliverables:

- Payment adapters.
- Webhook verification.
- Idempotent payment processing.
- Refunds.
- Courier adapters.
- Shipment tracking.

**Acceptance criteria:** Duplicate callbacks do not duplicate payments, refunds or stock movements.

## Phase 7 — Reporting & SaaS billing

Deliverables:

- Sales analytics.
- Inventory reports.
- Financial reports.
- Subscription plans.
- Entitlements.
- Subscription lifecycle.
- Usage limits.

**Acceptance criteria:** Tenant subscriptions and feature limits are enforced server-side.

## Phase 8 — Production hardening

Deliverables:

- Security review.
- Performance testing.
- E2E test suite.
- Backup restore test.
- Monitoring.
- Incident response documentation.
- Production deployment.
- Rollback testing.

**Acceptance criteria:** Release checklist is completed and critical business workflows have passed staging verification.

---

# 17. Engineering Rules — Non-Negotiable

1. Never bypass tenant isolation.
2. Never trust frontend-calculated prices.
3. Never update inventory without a ledger entry.
4. Never process payment callbacks without verification.
5. Never allow duplicate payment processing.
6. Never use floating-point values for money.
7. Never expose database errors to customers.
8. Never store secrets in Git.
9. Never deploy untested database migrations.
10. Never use Redis as the only source of financial or inventory truth.
11. Never perform critical operations without transaction boundaries.
12. Never assume a queue job executes exactly once.
13. Never allow unauthorized branch access.
14. Never delete financial history to correct a transaction; use reversals or adjustments.
15. Never consider frontend permission checks a replacement for backend authorization.

---

# 18. Documentation Requirements

Maintain these documents throughout development:

```
docs/
│
├── architecture/
│   ├── system-overview.md
│   ├── architecture-decisions.md
│   ├── tenant-architecture.md
│   └── module-boundaries.md
│
├── database/
│   ├── erd.md
│   ├── schema-conventions.md
│   └── migration-policy.md
│
├── api/
│   ├── api-standards.md
│   ├── authentication.md
│   └── error-codes.md
│
├── security/
│   ├── threat-model.md
│   ├── authorization.md
│   └── security-checklist.md
│
├── deployment/
│   ├── local-development.md
│   ├── staging.md
│   ├── production.md
│   ├── backup-restore.md
│   └── rollback.md
│
└── runbooks/
    ├── payment-failure.md
    ├── queue-failure.md
    └── database-recovery.md
```

Every significant architecture decision should have an Architecture Decision Record (ADR) explaining the context, decision, alternatives and consequences.

---

# 19. Definition of Production-Ready

Do not declare Zylvexa Commerce production-ready simply because the main features work.

The platform must satisfy these conditions:

- Tenant isolation verified.
- RBAC verified.
- Database constraints implemented.
- Inventory ledger implemented.
- Order state machine implemented.
- Payment idempotency implemented.
- Webhook verification implemented.
- Background jobs monitored.
- Automated tests passing.
- Critical E2E workflows passing.
- Security review completed.
- Load testing completed.
- Database backups configured.
- Restore procedure tested.
- Staging deployment successful.
- Production monitoring configured.
- Rollback procedure tested.
- API documentation published.
- Incident response process documented.

---

# 20. Final Architecture Recommendation

Start with this stack:

| Layer                  | Technology                                  |
| ---------------------- | ------------------------------------------- |
| Admin dashboard        | Next.js                                     |
| Customer storefront    | Next.js                                     |
| Backend                | NestJS                                      |
| Language               | TypeScript                                  |
| ORM                    | Prisma                                      |
| Database               | PostgreSQL                                  |
| Cache                  | Redis                                       |
| Queue                  | BullMQ                                      |
| API                    | REST                                        |
| Authentication         | Passport + JWT                              |
| Validation             | class-validator                             |
| Frontend data fetching | TanStack Query                              |
| Frontend forms         | React Hook Form + Zod                       |
| Testing                | Jest + Supertest + Playwright               |
| Containers             | Docker                                      |
| Reverse proxy          | Nginx                                       |
| CI/CD                  | GitHub Actions                              |
| Monitoring             | Sentry + OpenTelemetry + Prometheus/Grafana |

**Architecture decision:** Modular monolith first, with clear domain boundaries and an outbox/event-driven integration strategy. Extract microservices only when independently scaling or deploying a domain becomes a real requirement.

**Final objective:** Build Zylvexa Commerce as a secure, maintainable, multi-tenant SaaS product that can serve multiple real businesses, rather than a portfolio CRUD application.



# **21. Recommended implementation strategy**

There is one important consideration before starting.

Your existing Zylvexa project already has Laravel backend and Next.js frontend repositories. I recommend **not replacing the existing production backend immediately**. Create a separate NestJS implementation, validate it, and migrate domain by domain when it is ready.&#x20;

Suggested new development structure:

| Repository                        | Purpose                       |
| --------------------------------- | ----------------------------- |
| `zylvexa-commerce-api`            | New NestJS backend            |
| `zylvexa-commerce-admin`          | Next.js admin                 |
| `zylvexa-commerce-storefront`     | Next.js storefront            |
| `zylvexa-commerce-infrastructure` | Deployment and infrastructure |

You can keep the existing Laravel application operational during development.

## **22. Additional production requirements**

I would add three things to the architecture above:

**1. Object storage**

Use S3-compatible storage or Cloudflare R2 for:

- Product images
- Business logos
- Invoices
- Exported reports
- Customer-uploaded documents

Do not store uploaded files directly inside application containers.

**2. Accounting foundation**

Even if you don't initially build a complete accounting system, design financial transaction references carefully. Later, you should be able to add:

- Chart of accounts
- Journal entries
- General ledger
- Accounts receivable
- Accounts payable
- Financial statements

**3. Offline POS readiness**

Eventually support:

- Local cart persistence
- Temporary offline sales
- Sync queues
- Conflict resolution
- Duplicate transaction prevention

Do not attempt offline financial synchronization in the first release. Design the POS APIs so that it can be added safely.

# **23. Your first 7 development days**

Don't start by generating 30 modules with AI. First establish the architecture and understand every component.

## **Week 1 execution checklist**

**Development progress**

# **0%**

0 of 28 tasks completed

**Day 1: Architecture and repository setup**

0/4

Create the new repository

Configure pnpm workspace

Set up TypeScript and ESLint

Create architecture documentation

**Day 2: Docker infrastructure**

0/4

Configure PostgreSQL

Configure Redis

Configure Docker Compose

Set up environment variables

**Day 3: NestJS foundation**

0/4

Initialize NestJS

Configure Prisma

Configure global validation

Create health-check endpoint

**Day 4: Next.js applications**

0/4

Initialize admin application

Initialize storefront application

Configure shared UI conventions

Set up API client

**Day 5: Database and tenancy design**

0/4

Design tenant ERD

Design users and memberships

Design roles and permissions

Document isolation strategy

**Day 6: Quality and automation**

0/4

Configure Jest

Add initial unit tests

Create GitHub Actions CI

Configure lint and build checks

**Day 7: Review and first deployment**

0/4

Run all applications together

Test API connectivity

Review Docker logs

Document setup and decisions

Reset checklist

# **24. How I recommend using AI during development**

Since you use AI coding assistants, establish these rules:

1. Ask AI to explain the architecture before generating code.
2. Develop one module at a time.
3. Ask for tests alongside implementation.
4. Review every database migration.
5. Ask AI to identify security and tenant-isolation risks.
6. Never blindly accept generated authentication or payment code.
7. Understand every important service and transaction.

For every module, follow this cycle:

`Understand → Design → Implement → Test → Review → Document → Integrate`

## **25. Our development starting point**

I suggest we develop this project in the following order:

**First deliverable: Production-ready project foundation**

- pnpm monorepo
- NestJS backend
- Next.js admin
- Next.js storefront
- PostgreSQL
- Prisma
- Redis
- BullMQ
- Docker Compose
- GitHub Actions
- Environment configuration
- Health checks
- Logging
- Initial architecture documentation

Then we move to authentication and multi-tenancy.

**One important rule: We will not move to the next phase until the current phase passes its acceptance criteria.**


