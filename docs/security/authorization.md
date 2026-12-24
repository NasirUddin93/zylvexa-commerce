# Authorization

- Permission keys live in `packages/contracts/src/permissions.ts`; the API syncs them into the
  `permissions` table on boot.
- Routes declare `@RequirePermissions(PERMISSIONS.X)`; the guard rejects with 403 when the
  membership lacks any listed permission.
- System roles created per tenant: Owner, Admin, Manager, Cashier, Inventory Manager, Accountant,
  Sales Staff. System roles cannot be edited or deleted; custom roles can.
- **Anti-escalation**: when creating/updating roles, inviting or changing members, every granted
  permission must already be held by the actor (Owners hold all). A member limited to some branches
  cannot hand out a role for all branches, and cannot manage members who work in other branches.
- **Branch scope**: `allBranches` roles see all branches; otherwise only granted branches. Lists are
  filtered, and direct access to another branch's warehouse/stock returns 403/404.
- The admin UI hides actions the user cannot perform (`useCan`), but the API is the only enforcement point.
- **Cost prices** of products are `null` for members who hold none of `products.create`,
  `products.update`, `purchases.read` and `reports.view`, such as cashiers.
- **Purchase approval** is a separate permission (`purchases.approve`) from creating and receiving
  orders (`purchases.manage`). Someone who holds both, such as an Owner, may approve their own order.
- **Supplier payments** need `purchases.pay`. It also covers supplier balances, which include every
  branch, so branch-limited system roles do not have it.
- **POS**: cashiers hold `pos.sell` and see only their own sessions and sales. Discounts need
  `pos.discount`; terminals and other cashiers' sessions need `pos.manage` (Owner, Admin, Manager).
  Taking goods back needs `pos.refund` (the same roles), which also shows every POS sale in their branches.
- **Online orders**: `orders.read` shows orders of warehouses in the member's branches, `orders.manage`
  moves, ships, cancels and settles them and handles returns. Cashiers can look up orders but not change
  them. Online store settings and the payment and courier accounts need `tenant.manage`.
- **Refunds** need `orders.refund` as well as `orders.read`.
- **Reports** need `reports.view`, and the customer report also `customers.read`. Branch-limited members see only
  their branches. Every CSV download is written to the audit log.
- **Subscription** needs `subscription.manage`; of the system roles only Owner has it. After the subscription has ended, changing
  requests get 402 whatever the role, except on routes marked `@WorksWithoutSubscription()`
  ([rules](../architecture/subscriptions.md)).
- **Storefront customers** are not members and hold no permissions. `@CustomerRoute()` replaces the staff
  guards on their routes, and services filter by tenant **and** customer.
