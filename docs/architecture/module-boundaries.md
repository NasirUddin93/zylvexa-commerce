# Module boundaries

| Module                 | Owns                                                                                     | Exports (public API)                                            | Depends on                                                 |
| ---------------------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------- |
| auth                   | users' credentials, sessions, refresh tokens, user tokens                                | PasswordService, UserTokensService                              | audit, outbox                                              |
| users                  | own profile                                                                              | —                                                               | prisma                                                     |
| tenants                | tenants, settings, domains, memberships, invitations                                     | MembershipResolver, InvitationsService, TenantsService          | roles, audit, outbox, cache                                |
| roles                  | permission catalog, roles                                                                | RolesService                                                    | audit                                                      |
| branches               | branches                                                                                 | BranchesService                                                 | audit                                                      |
| warehouses             | warehouses, locations                                                                    | WarehousesService                                               | audit                                                      |
| catalog                | categories, brands, products, variants, images                                           | ProductsService                                                 | audit, cache                                               |
| inventory              | balances, movements, adjustments, transfers, reservations                                | StockLedgerService, ReservationsService, InventoryAccessService | audit, outbox, warehouses                                  |
| suppliers              | suppliers                                                                                | SuppliersService                                                | audit                                                      |
| purchases              | purchase orders, goods receipts, supplier returns and payments, purchase reports         | —                                                               | suppliers, inventory, audit                                |
| pos                    | terminals, cashier sessions, cash movements, POS sales, payments and returns, POS report | —                                                               | inventory, audit, catalog data (read-only)                 |
| storefront             | public read model, online store settings, delivery zones                                 | StorefrontService, OnlineStoreService                           | catalog data (read-only), warehouses, audit, cache         |
| customers              | customers, their sessions, password reset links and address books                        | CustomerSessionsService, CustomerPasswordResetsService          | storefront, auth (PasswordService), audit, outbox          |
| cart                   | carts                                                                                    | CartService                                                     | customers, storefront, catalog data (read-only)            |
| orders                 | checkout, orders, their addresses, status history and money received                     | OrdersService, OrderWorkflowService                             | cart, customers, storefront, inventory, audit, outbox      |
| payments               | payment accounts, attempts to pay, provider messages, refunds                            | PaymentAccountsService                                          | orders, audit, outbox                                      |
| shipments              | courier accounts, shipments and their events                                             | —                                                               | orders, inventory (access), audit                          |
| returns                | returns and what happens to the goods                                                    | —                                                               | orders, inventory, audit, outbox                           |
| reports                | nothing; reads sales, orders, payments and stock                                         | —                                                               | inventory (access), audit, other modules' data (read-only) |
| audit-logs             | audit trail                                                                              | AuditService (global)                                           | —                                                          |
| notifications (worker) | email, alert, maintenance processors                                                     | —                                                               | mail, queue                                                |

Rules:

1. A module never writes another module's tables directly. Example: POS and orders call
   `StockLedgerService`/`ReservationsService` instead of touching `inventory_balances`.
2. Cross-module side effects go through the outbox (`OutboxService.add` inside the same transaction).
3. Frontends import only `@zylvexa/contracts`, `@zylvexa/shared-utils` and `@zylvexa/ui`. ESLint
   (`packages/eslint-config/react.js`) blocks imports of `@prisma/*` and API source.
