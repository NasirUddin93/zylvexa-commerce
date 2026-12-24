# Online orders

A business opts in to selling online, and customers of its storefront get an **account**, a
**cart**, a **checkout** and **order tracking**. Staff handle the orders in the admin app.

Customer routes (`/api/v1/storefront`) need the `x-storefront-host` header. "Customer" also needs
`Authorization: Bearer <customer token>`.

| Endpoint                                                      | Access   |
| ------------------------------------------------------------- | -------- |
| `POST /auth/register`, `/auth/login`                          | Public   |
| `POST /auth/forgot-password`, `/auth/reset-password`          | Public   |
| `POST /auth/logout`                                           | Customer |
| `GET`, `PATCH /account`, `POST /account/password`             | Customer |
| `GET`, `POST /account/addresses`, `PUT`, `DELETE …/:id`       | Customer |
| `GET`, `DELETE /cart`, `PUT`, `DELETE /cart/items/:variantId` | Customer |
| `POST /cart/merge`                                            | Customer |
| `POST /checkout`                                              | Customer |
| `GET /orders`, `/orders/:id`, `POST /orders/:id/cancel`       | Customer |
| `POST /orders/track`                                          | Public   |

| Staff endpoint (`/api/v1`)                                | Permission         |
| --------------------------------------------------------- | ------------------ |
| `GET`, `PUT /online-store`                                | `tenant.manage`    |
| `GET /orders`, `/orders/:id`                              | `orders.read`      |
| `POST /orders/:id/status`, `/:id/cancel`, `/:id/payments` | `orders.manage`    |
| `GET /customers`, `/customers/:id`                        | `customers.read`   |
| `PATCH /customers/:id` (disable or enable)                | `customers.manage` |

## Store

- Taking orders is opt-in (`online_store_settings`). Without it the storefront is a catalog, and a
  business that only uses the POS cannot have its stock reserved from the internet.
- One warehouse supplies all online orders. Once it is set, only its stock counts for the public
  `inStock` flag. Changing it affects new orders only.
- Delivery costs a fee per order, which can differ per zone and is not taxed ([rules](shipping-returns.md#delivery-fee)).

## Customers

- A customer belongs to one tenant. The same email at two stores is two unrelated accounts, and
  customers have nothing to do with `users`, who run businesses.
- The tenant always comes from the storefront host, and a session is only found together with its
  tenant. A token from store A is answered with 401 at store B.
- Sessions are opaque tokens checked on every request ([ADR 0007](../decisions/0007-customer-sessions.md)).
  Disabling a customer or changing the password ends them at once.
- `POST /auth/forgot-password` answers the same whether or not the account exists. The emailed link leads
  to the store where it was asked for, works once, for 30 minutes, and only the newest one works. Choosing
  a new password signs out every device and lifts a lockout. The worker makes the token when it sends the
  email, so the outbox and the queue never hold it.

## Cart

- One cart per customer. It stores variants and quantities; prices, tax, names and availability are
  read from the catalog on every request.
- A line that cannot be ordered has an `issue`. `UNAVAILABLE` lines are left out of the totals.
  Exact stock is never shown.
- Before sign-in the cart lives in the browser. `POST /cart/merge` adds it afterwards and keeps the
  larger quantity, so repeating the request is harmless.

## Checkout

One transaction, in this order:

1. Check that the store takes orders and lock the cart row. A second checkout of the same cart waits
   and then finds it empty.
2. Price every line with `priceLine`/`sumLines` and compare with the client's `expectedTotal`. If
   they differ the request is refused with `CONFLICT` and the new total.
3. Reserve stock through `ReservationsService.hold`, which uses `StockLedgerService` and locks the
   balance rows in one fixed order. Of two customers racing for the last unit, one gets
   `INSUFFICIENT_STOCK` and keeps the cart.
4. Take the order number, write the order, empty the cart, and add the `order.placed` outbox event.

The body has the address, payment method and note, but never products or prices. `Idempotency-Key` is
required and scoped to the customer, so a key never replays someone else's order.

Names, prices, cost, tax and address are copied to the order. Later catalog or address book changes do
not alter it.

## Lifecycle

```
PENDING → CONFIRMED → PROCESSING → READY_TO_SHIP → SHIPPED → DELIVERED
   └──────────┴────────────┴──────────────┴→ CANCELLED     └→ FAILED  └→ PARTIALLY_RETURNED → RETURNED
```

| Status              | Values                                             | Changes when                                                      |
| ------------------- | -------------------------------------------------- | ----------------------------------------------------------------- |
| `status`            | the lifecycle above                                | staff or the courier move it on, it is cancelled, or goods return |
| `fulfillmentStatus` | `UNFULFILLED`, `FULFILLED`                         | the goods leave the warehouse (`SHIPPED`)                         |
| `paymentStatus`     | `UNPAID`, `PAID`, `PARTIALLY_REFUNDED`, `REFUNDED` | cash is recorded, an online payment arrives, or money goes back   |

- The stock hold itself has no expiry. It ends when the
  order ships (`RESERVATION_CONSUMED` movement) or is cancelled (released). Staff cannot release or
  consume an order's reservation through the inventory API. An online order that is not paid in time is
  cancelled by the worker, which releases its stock ([payments](payments.md)).
- Every change locks the order row first, so shipping and cancelling at the same time cannot both
  succeed.
- Customers can cancel while the order is `PENDING` and unpaid. After that only staff can, until it ships.
- `FAILED` means the delivery failed, e.g. the customer refused the parcel. The goods are **not** put
  back automatically: inspect them, then record them as a return ([rules](shipping-returns.md#returns)).
- Payment methods: `CASH_ON_DELIVERY`, where staff record the whole amount once, after delivery, and
  `ONLINE`, which has to be paid before the order can be confirmed ([payments](payments.md)).
- `OrderWorkflowService` is the only code that changes the status or the money of an order.
- `order_status_history` and `order_payments` are append-only (triggers reject UPDATE/DELETE). Staff
  notes are never shown to customers.
- Staff see the orders of warehouses in their branches. Customers belong to the whole tenant.
- Customers get an email when an order is placed, confirmed, shipped (with the tracking number), delivered,
  cancelled or failed, when a return is accepted or rejected, and when a refund has gone back.

## Tracking without signing in

`POST /orders/track` needs the order number and the phone number of the delivery address, and returns
only the status, its history and how to follow the parcel. Order numbers are easy to guess, so a wrong phone number gives the
same 404 as an unknown order, and the route has the strict rate limit of the sign-in routes.

## Admin screens

| Page                             | Shows                                                    | Needs                                |
| -------------------------------- | -------------------------------------------------------- | ------------------------------------ |
| `/orders`, `/orders/[id]`        | orders, and the buttons that move an order on            | `orders.read`, `orders.manage`       |
| `/customers`, `/customers/[id]`  | customers with their orders, and disabling an account    | `customers.read`, `customers.manage` |
| `/settings`, "Online store" card | taking orders, the warehouse, delivery fees, return days | `tenant.manage`                      |

- The order list reloads every 30 seconds, because orders arrive from outside.
- `PENDING` is shown as "New" and `FAILED` as "Delivery failed".
- Every step sends an `Idempotency-Key` and keeps it until the server answers, so repeating a step after
  a lost connection does nothing twice.

## In the storefront app

- The storefront server calls the API; browsers never do. Every call goes through `request()` in
  `lib/api.ts`, and forms use Server Actions.
- The customer token is in an `httpOnly`, `SameSite=Lax` cookie without a `Domain` attribute, so one
  store's cookie is never sent to another. On https it is `Secure` and named `__Host-customer`. Only
  local addresses (`*.localhost`) work over http: **customers cannot sign in to any other store address
  without TLS**.
- Next.js refuses a Server Action when the browser's `Origin` differs from `X-Forwarded-Host`. The proxy
  must send the host with its port (`$http_host` in Nginx).
- Someone counts as signed in only if the API accepts the token. After a session ends, public pages
  treat them as a visitor and account pages ask them to sign in.
- The visitor's cart is in `localStorage`. Signing in or registering merges it, and it is emptied only
  if the merge succeeded.
- Checkout reuses its `Idempotency-Key` until the address, note or total changes, so a repeated click or
  a retry after a lost answer places one order.
- Rate limits count per IP address and route: 10 requests per minute for sign-in, registration, password
  change and reset, and tracking, and 120 for the others, including checkout. **Every** call the storefront server makes
  must forward the shopper's `X-Forwarded-For` header, and the API needs `TRUST_PROXY=true`. Otherwise all
  shoppers of all stores share one limit.
- Forward that header unchanged. The API trusts one proxy and uses the last address in it, which is the
  one Nginx added; the shopper can fake the ones before it.
- Format money with `formatMoney`. Stored amounts have no trailing zeros, so a cart total of `700.00` is
  `700` on the order.
- `acceptsOrders` in `GET /tenant` is cached for a minute. Checkout always checks the current setting.

Not built yet: guest checkout, email verification for customers, customer groups and
ledger, coupons and invoices.
