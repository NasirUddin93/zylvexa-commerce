# Zylvexa Commerce: সম্পূর্ণ গাইড

শুরু থেকে শেষ পর্যন্ত: project কী, কীভাবে সাজানো, কীভাবে setup ও run করবেন, আর কীভাবে ব্যবহার করবেন। প্রতিটি বিষয়ের
গভীর নিয়ম ইংরেজি documentation-এ আছে; সঙ্গে link দেওয়া আছে।

1. [Project-টি কী](#1-project-টি-কী)
2. [Architecture](#2-architecture)
3. [Setup](#3-setup)
4. [Database](#4-database)
5. [Project চালানো](#5-project-চালানো)
6. [ব্যবহারবিধি](#6-ব্যবহারবিধি)
7. [API](#7-api)
8. [কোড বদলানো ও টেস্ট](#8-কোড-বদলানো-ও-টেস্ট)
9. [Production](#9-production)
10. [সমস্যা হলে](#10-সমস্যা-হলে)

## 1. Project-টি কী

একটি multi-tenant SaaS: একই software-এ অনেক ব্যবসা আলাদা আলাদাভাবে চলে, কেউ কারও data দেখতে পায় না। একটি account দিয়ে
একাধিক ব্যবসা চালানো যায়।

| কে ব্যবহার করে       | কোথায়                          | কী করে                                                       |
| ------------------- | ------------------------------ | ------------------------------------------------------------ |
| ব্যবসার মালিক ও কর্মী | Admin (`apps/admin`)           | পণ্য, stock, ক্রয়, POS বিক্রি, order, report, কর্মী              |
| ক্রেতা               | Storefront (`apps/storefront`) | পণ্য দেখা, cart, order, payment, return                       |
| Platform-এর মালিক   | Server-এর command              | Subscription invoice ([নিয়ম](architecture/subscriptions.md)) |

এখনো নেই: guest checkout, ছবি upload (শুধু ছবির URL দেওয়া যায়), coupon, bKash-এর সরাসরি integration, SMS। SSLCommerz ও
Steadfast এখনো শুধু নকল server দিয়ে পরীক্ষা করা হয়েছে, আসল account দিয়ে নয়।

## 2. Architecture

```
 browser ──► Nginx ──┬──► Admin (Next.js) ───────┐
                     ├──► Storefront (Next.js) ──┤
                     └──► API (NestJS) ◄─────────┘
                            │        │
                     PostgreSQL    Redis (cache, rate limit, queue)
                            │        │
                            └─ Worker (একই code, আলাদা process) ──► Email, SSLCommerz, Steadfast
```

নিজের computer-এ Nginx লাগে না।

| অংশ        | প্রযুক্তি                       | কাজ                                                                  |
| ---------- | ---------------------------- | -------------------------------------------------------------------- |
| API        | NestJS 11, Prisma 6          | সব ব্যবসায়িক নিয়ম, permission ও data                                  |
| Worker     | NestJS, BullMQ               | Email, payment যাচাই, মেয়াদ শেষ হওয়া stock reservation ছাড়া, courier |
| Admin      | Next.js 15, TanStack Query   | ব্যবসার dashboard                                                     |
| Storefront | Next.js 15 server components | প্রতিটি ব্যবসার online দোকান, host নাম দেখে চেনে                       |
| Database   | PostgreSQL 16                | সব স্থায়ী data                                                        |
| Redis      | Redis 7                      | Queue, cache, rate limit                                             |

### Folder

```
apps/api/src/modules/   প্রতিটি বিষয়ের আলাদা module: catalog, inventory, orders, payments, pos, purchases ...
apps/api/prisma/        database schema, migration, demo data
apps/admin/             app/ = পাতা, features/ = প্রতিটি বিষয়ের component
apps/storefront/        online দোকান
packages/contracts/     API ও frontend-এর একই type, permission ও error code
packages/shared-utils/  টাকার হিসাব, pagination
packages/ui/            একই রকম button, table ইত্যাদি
e2e/                    browser test
infrastructure/         Nginx, monitoring, backup script
docs/                   documentation
```

### যে নিয়মগুলো পুরো project ধরে রাখে

- **ব্যবসা আলাদা**: প্রতিটি table-এ `tenant_id` আছে, আর প্রতিটি query সেটা দিয়ে ছাঁকা হয় ([বিস্তারিত](architecture/tenant-architecture.md))।
- **Permission** শুধু API-ই ঠিক করে; admin শুধু button লুকায় ([বিস্তারিত](security/authorization.md))।
- **Stock** কখনো সরাসরি বদলানো হয় না। প্রতিটি পরিবর্তন `StockLedgerService` দিয়ে যায় এবং ইতিহাসে থাকে ([কেন](decisions/0003-inventory-ledger.md))।
- **টাকা** কখনো float নয়: database-এ `Decimal(19,4)`, API-তে `"120.50"`-এর মতো string ([কেন](decisions/0006-money.md))।
- **দুবার click করলেও একবারই হয়**: stock ও টাকার request-এ `Idempotency-Key` লাগে।
- **Email ইত্যাদি হারায় না**: মূল কাজের একই transaction-এ `outbox_events`-এ লেখা হয়, পরে worker পাঠায় ([কেন](decisions/0004-outbox.md))।

একটি request-এর পথ: rate limit → login যাচাই → ব্যবসা ও permission যাচাই → input যাচাই → controller → service → database।
আরও: [system overview](architecture/system-overview.md), [module-এর সীমানা](architecture/module-boundaries.md)।

## 3. Setup

লাগবে: **Node.js 22** (কমপক্ষে 20.11), **pnpm 10**, **Docker** (Compose সহ) ও Git।

```bash
node -v && pnpm -v && docker compose version
```

pnpm না থাকলে: `npm install -g pnpm@10`

Project folder-এর ভেতরে, এই ক্রমে:

```bash
pnpm install             # সব package
cp .env.example .env     # settings; নিজের computer-এ বদলানো লাগে না
pnpm infra:up            # Docker-এ PostgreSQL, Redis ও Mailpit
pnpm build:packages      # packages/ build; এটা ছাড়া app চলে না
pnpm db:deploy           # database-এর সব table
pnpm db:seed             # demo দোকান
```

### `.env`-এর গুরুত্বপূর্ণ মান

| নাম                           | কাজ                                                                              |
| ----------------------------- | -------------------------------------------------------------------------------- |
| `DATABASE_URL`, `REDIS_URL`   | Database ও Redis-এর ঠিকানা                                                       |
| `POSTGRES_PORT`, `REDIS_PORT` | Docker কোন port-এ খুলবে। বদলালে উপরের URL-ও বদলান                                 |
| `JWT_ACCESS_SECRET`           | Login token-এর গোপন key। Production-এ নতুন দিন: `openssl rand -base64 48`         |
| `CREDENTIALS_ENCRYPTION_KEY`  | ব্যবসাগুলোর payment ও courier key এটা দিয়ে encrypt হয়। হারালে সবাইকে আবার দিতে হবে |
| `STOREFRONT_ROOT_DOMAIN`      | দোকানের ঠিকানা হয় `<slug>.<এই domain>`                                           |
| `SMTP_*`                      | Email server। নিজের computer-এ Mailpit                                           |
| `BILLING_*`                   | ব্যবসাগুলো platform-কে যেভাবে টাকা দেয়                                             |

`.env` কখনো Git-এ দেবেন না। `.env` বদলালে API ও worker আবার চালু করুন।

## 4. Database

`pnpm infra:up` নিজেই PostgreSQL চালু করে এবং `zylvexa` ও `zylvexa_test` (শুধু টেস্টের জন্য) database বানায়। আলাদা করে
PostgreSQL install করা লাগে না।

| মান      | নিজের computer-এ       |
| -------- | ---------------------- |
| Host     | `localhost`            |
| Port     | `5433`                 |
| Database | `zylvexa`              |
| User     | `zylvexa`              |
| Password | `zylvexa_dev_password` |

DBeaver, pgAdmin ইত্যাদিতে এই মানগুলো দিন। Terminal-এ:

```bash
docker compose exec postgres psql -U zylvexa -d zylvexa
```

**নিজের PostgreSQL ব্যবহার করতে চাইলে**: version 16-এ একটি খালি database বানান, `.env`-এর `DATABASE_URL`-এ তার ঠিকানা দিন, তারপর
`pnpm db:deploy`।

### কোন command কখন

| Command                        | কখন                                                             |
| ------------------------------ | --------------------------------------------------------------- |
| `pnpm db:deploy`               | প্রথমবার, আর নতুন code নামানোর (`git pull`) পর। Data মোছে না      |
| `pnpm db:migrate --name <নাম>` | `apps/api/prisma/schema.prisma` বদলানোর পর নতুন migration বানাতে |
| `pnpm db:seed`                 | Demo দোকান। আবার চালালে দ্বিতীয়বার বানায় না                      |
| `pnpm db:studio`               | Browser-এ table দেখতে                                           |

পুরো database মুছে নতুন করে শুরু করতে (**সব data চিরতরে মুছে যাবে**, শুধু নিজের computer-এ):

```bash
docker compose down -v
pnpm infra:up
```

তারপর `pnpm db:deploy` ও `pnpm db:seed`।

### প্রধান table

| বিষয়       | Table                                                                               |
| ---------- | ----------------------------------------------------------------------------------- |
| Account    | `users`, `sessions`, `tenants` (ব্যবসা), `tenant_memberships`, `roles`               |
| জায়গা      | `branches`, `warehouses`                                                            |
| পণ্য        | `products`, `product_variants`, `categories`, `brands`                              |
| Stock      | `inventory_balances` (এখন কত), `inventory_movements` (ইতিহাস), `stock_reservations` |
| ক্রয়        | `suppliers`, `purchase_orders`, `goods_receipts`, `supplier_payments`               |
| POS        | `pos_terminals`, `pos_sessions`, `pos_sales`                                        |
| Online     | `customers`, `carts`, `orders`, `payments`, `refunds`, `shipments`, `order_returns` |
| ভেতরের কাজ | `outbox_events`, `audit_logs`, `idempotency_keys`, `backup_runs`                    |

সব সম্পর্কের ছবি: [ERD](database/erd.md)। Stock, টাকা বা order কখনো SQL দিয়ে হাতে বদলাবেন না; হিসাব আর ইতিহাস মিলবে না।

## 5. Project চালানো

চারটি আলাদা terminal-এ:

```bash
pnpm dev:api
```

```bash
pnpm dev:worker
```

```bash
pnpm dev:admin
```

```bash
pnpm dev:storefront
```

Worker না চললে email যাবে না, আর সময়মতো payment না হওয়া order বাতিল হবে না।

| কী            | ঠিকানা                                                        |
| ------------- | ------------------------------------------------------------- |
| Admin         | http://localhost:3100                                         |
| Demo দোকান    | http://demo-shop.localhost:3200                               |
| API-র তালিকা  | http://localhost:4000/api/docs                                |
| API সুস্থ কি না | http://localhost:4000/api/health/ready                        |
| সব email      | http://localhost:8025 (Mailpit; কোনো email সত্যি বাইরে যায় না) |

Demo login: `demo-owner@zylvexa.test` / `DemoOwner#2026`

বন্ধ করতে প্রতিটি terminal-এ `Ctrl+C`, তারপর `pnpm infra:down`। Data থেকে যায়। পরের বার শুধু `pnpm infra:up` আর চারটি command।

**সব একসঙ্গে Docker-এ**, production-এর মতো করে: `.env`-এ একটি আসল `JWT_ACCESS_SECRET` দিন (নমুনা মানে API চালু হয় না), তারপর
`docker compose --profile app up -d --build`। Admin: http://admin.localhost:8088, দোকান: `http://<slug>.localhost:8088`।

## 6. ব্যবহারবিধি

### প্রথমবার: ব্যবসা খোলা

1. Admin-এ **Register** করুন। যাচাইয়ের email আসবে Mailpit-এ; link-এ click করুন।
2. ব্যবসার নাম দিয়ে **Create business**। একটি শাখা, একটি গুদাম, সব role এবং ১৪ দিনের trial নিজে থেকেই তৈরি হয়।
3. **Settings**-এ সময়-অঞ্চল ইত্যাদি ঠিক করুন।
4. **Categories & brands**, তারপর **Products**-এ পণ্য যোগ করুন। প্রতিটি পণ্যের এক বা একাধিক variant (size, রং) থাকে; দাম, SKU ও stock variant-এর।
5. **Inventory**-তে শুরুর stock দিন।
6. **Employees**-এ কর্মীকে email দিয়ে ডাকুন এবং role দিন।

তৈরি role: Owner, Admin, Manager, Cashier, Inventory Manager, Accountant, Sales Staff। নিজের মতো role বানাতে **Roles & Permissions**।

### দোকানে বিক্রি (POS)

1. **POS → Terminals**: একটি terminal বানান (একবারই)।
2. **Sell**: drawer-এর শুরুর টাকা লিখে session খুলুন।
3. Barcode scan করুন বা পণ্য খুঁজুন, টাকা নিন (cash, card, mobile), receipt print করুন।
4. ফেরত নিতে **Sales**-এ বিক্রিটি খুলুন।
5. দিন শেষে টাকা গুনে session বন্ধ করুন; কম-বেশি হলে দেখাবে।

### Online বিক্রি

1. **Settings → Online store**: কোন গুদাম থেকে যাবে ও delivery খরচ ঠিক করে order নেওয়া চালু করুন। চালু না করলে দোকান শুধু catalog।
2. ঐচ্ছিক: **Online payments**-এ SSLCommerz, **Courier**-এ Steadfast, **Your own domain**-এ নিজের domain।
3. ক্রেতা account খুলে order করে।
4. **Orders**-এ order এগোয়:

   ```
   PENDING → CONFIRMED → PROCESSING → READY_TO_SHIP → SHIPPED → DELIVERED
   ```

   পাঠানোর আগ পর্যন্ত বাতিল করা যায়; তখন আটকে রাখা stock ছাড়া পায়।

5. `READY_TO_SHIP` হলে order-এর পাতা থেকে courier book করুন। **Shipments** ও **Returns**-এ সব parcel ও ফেরত একসঙ্গে।

### ক্রয়

**Suppliers**-এ supplier → **Purchases**-এ order → submit → approve → মাল এলে receive (তখনই stock বাড়ে) → supplier-কে দেওয়া টাকা লিখুন।

### অন্য কাজ

| কাজ                           | কোথায়                        |
| ----------------------------- | ---------------------------- |
| এক গুদাম থেকে আরেকটিতে পাঠানো  | Inventory → Transfers        |
| Stock কেন বদলেছে              | Inventory → Movement history |
| বিক্রি, লাভ, stock-এর মূল্য, CSV | Reports                      |
| কে কী বদলেছে                  | Audit log                    |
| Plan ও invoice                | Subscription                 |

Trial বা মেয়াদ শেষ হলে ব্যবসাটি শুধু দেখা যায়, বদলানো যায় না। নিজের computer-এ সময় বাড়াতে, আর নকল payment ও courier দিয়ে
পরীক্ষা করতে: [local development](deployment/local-development.md)। **Steadfast-এর test mode নেই: আসল key দিলে প্রতিটি booking আসল parcel।**

বিস্তারিত নিয়ম: [POS](architecture/pos.md), [online order](architecture/online-orders.md), [payment](architecture/payments.md),
[delivery ও return](architecture/shipping-returns.md), [ক্রয়](architecture/purchasing.md), [report](architecture/reports.md)।

## 7. API

ঠিকানা: `http://localhost:4000/api/v1`। প্রতিটি route, field ও নমুনা http://localhost:4000/api/docs-এ; সেখান থেকেই চালিয়ে দেখা যায়।

### একটি সম্পূর্ণ উদাহরণ

`jq` লাগবে।

```bash
API=http://localhost:4000/api/v1

# 1. Login। x-client-type: native দিলে refresh token cookie-র বদলে উত্তরে আসে
TOKEN=$(curl -s $API/auth/login -H 'content-type: application/json' -H 'x-client-type: native' \
  -d '{"email":"demo-owner@zylvexa.test","password":"DemoOwner#2026"}' | jq -r .data.accessToken)

# 2. কোন ব্যবসা
TENANT=$(curl -s $API/tenants -H "authorization: Bearer $TOKEN" | jq -r '.data[0].id')

# 3. পণ্যের তালিকা
curl -s "$API/products?page=1&pageSize=5&search=shirt" \
  -H "authorization: Bearer $TOKEN" -H "x-tenant-id: $TENANT" | jq

# 4. Stock ৫টি বাড়ানো
WAREHOUSE=$(curl -s $API/warehouses -H "authorization: Bearer $TOKEN" -H "x-tenant-id: $TENANT" | jq -r '.data[0].id')
VARIANT=$(curl -s "$API/inventory/balances" -H "authorization: Bearer $TOKEN" -H "x-tenant-id: $TENANT" | jq -r '.data[0].variantId')
curl -s $API/inventory/adjustments -H "authorization: Bearer $TOKEN" -H "x-tenant-id: $TENANT" \
  -H "idempotency-key: $(uuidgen)" -H 'content-type: application/json' \
  -d "{\"warehouseId\":\"$WAREHOUSE\",\"reason\":\"CORRECTION\",\"items\":[{\"variantId\":\"$VARIANT\",\"quantityDelta\":5}]}" | jq
```

### Header

| Header                          | কখন                                                                         |
| ------------------------------- | --------------------------------------------------------------------------- |
| `Authorization: Bearer <token>` | Login লাগে এমন সব route। Token ১৫ মিনিট চলে; `POST /auth/refresh` নতুন দেয়   |
| `x-tenant-id`                   | একটি ব্যবসার সব route                                                        |
| `Idempotency-Key`               | Stock, টাকা ও order বদলানো route। প্রতিটি নতুন কাজে নতুন UUID, আবার চেষ্টায় একই |
| `x-storefront-host`             | দোকানের route (`/storefront/...`), যেমন `demo-shop.localhost`               |

### উত্তরের গঠন

```json
{ "success": true, "message": "...", "data": {}, "meta": { "page": 1, "pageSize": 20, "total": 42, "totalPages": 3 } }
{ "success": false, "message": "...", "error": { "code": "INSUFFICIENT_STOCK", "details": [], "correlationId": "..." } }
```

`correlationId` দিয়ে log-এ ঠিক সেই request খুঁজে পাওয়া যায়। সব code: [error codes](api/error-codes.md)।

### Route-এর দল

| বিষয়             | Route                                                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Login            | `/auth/*`, `/users/me`                                                                                                   |
| ব্যবসা            | `/tenants`, `/tenants/current`, `/branches`, `/warehouses`, `/subscription`, `/audit-logs`                               |
| কর্মী             | `/members`, `/invitations`, `/roles`, `/permissions`                                                                     |
| পণ্য              | `/products`, `/categories`, `/brands`                                                                                    |
| Stock            | `/inventory/balances`, `/movements`, `/adjustments`, `/transfers`, `/reservations`                                       |
| ক্রয়              | `/suppliers`, `/purchase-orders`, `/goods-receipts`, `/supplier-returns`, `/supplier-payments`, `/supplier-balances`     |
| POS              | `/pos/terminals`, `/pos/sessions`, `/pos/sales`                                                                          |
| Order            | `/orders`, `/orders/:id/refunds`, `/orders/:id/shipments`, `/orders/:id/returns`, `/shipments`, `/returns`, `/customers` |
| দোকানের settings | `/online-store`, `/payment-account`, `/courier-account`                                                                  |
| Report           | `/reports/*`                                                                                                             |
| দোকান (ক্রেতা)    | `/storefront/products`, `/storefront/auth/*`, `/storefront/cart`, `/storefront/checkout`, `/storefront/orders`           |

আরও: [API-র নিয়ম](api/api-standards.md), [login ও token](api/authentication.md)।

## 8. কোড বদলানো ও টেস্ট

নতুন একটি feature সাধারণত এভাবে হয়:

1. Table লাগলে `schema.prisma` বদলে `pnpm db:migrate --name <নাম>` ([নিয়ম](database/migration-policy.md))।
2. `packages/contracts`-এ type বা permission, তারপর `pnpm build:packages`।
3. `apps/api/src/modules/<বিষয়>`-এ controller, dto ও service; route-এ `@RequirePermissions`।
4. `apps/admin/features/<বিষয়>`-এ পাতা।
5. `apps/api/test`-এ টেস্ট, অন্য ব্যবসা ও কম permission-এর কর্মী দিয়েও।

```bash
pnpm lint && pnpm typecheck && pnpm format:check
pnpm test                # unit
pnpm test:e2e            # আসল database-এ API; শুধু zylvexa_test-এর data মোছে
pnpm test:browser        # Chrome-এ পুরো workflow, কয়েক মিনিট লাগে
```

Push করলে GitHub Actions এগুলো আবার চালায়। Release-এর আগে: [security checklist](security/security-checklist.md)।

## 9. Production

ধাপে ধাপে [production guide](deployment/production.md)। সঙ্গে লাগবে:

- [প্রতিদিনের backup ও restore](deployment/backup-restore.md)
- [Monitoring ও alert](deployment/monitoring.md)
- [বিপদ হলে কী করবেন](runbooks/incident-response.md)
- [আগের version-এ ফেরা](deployment/rollback.md)

## 10. সমস্যা হলে

| যা দেখছেন                                       | কারণ ও সমাধান                                                                              |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `Cannot find module '@zylvexa/contracts'`       | `pnpm build:packages`                                                                      |
| `Invalid environment configuration`             | `.env` নেই, বা তালিকার নামগুলোর মান ভুল                                                      |
| `Can't reach database server at localhost:5433` | `pnpm infra:up`; Docker চলছে কি না দেখুন                                                    |
| `port is already allocated`                     | Port অন্য কিছু ব্যবহার করছে। `.env`-এ `POSTGRES_PORT` বা `REDIS_PORT` ও URL দুটোই বদলান        |
| `The table ... does not exist`                  | `pnpm db:deploy`                                                                           |
| Email আসছে না                                   | `pnpm dev:worker` চলছে কি? Email থাকে http://localhost:8025-এ                              |
| দোকানের পাতা পাওয়া যাচ্ছে না                     | ঠিকানা `<slug>.localhost:3200` হতে হবে, শুধু `localhost:3200` নয়                             |
| দোকানে order করা যাচ্ছে না                       | **Settings → Online store** চালু করুন                                                        |
| `402 SUBSCRIPTION_INACTIVE`                     | Trial শেষ; [সময় বাড়ান](deployment/local-development.md#online-payments-without-an-account) |
| `423 ACCOUNT_LOCKED`                            | ৫ বার ভুল password; ১৫ মিনিট পরে চেষ্টা করুন                                                  |
