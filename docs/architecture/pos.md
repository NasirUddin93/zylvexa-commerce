# Point of sale

A **terminal** belongs to one warehouse. A cashier opens a **session** on it with an opening float,
sells, and closes the register by counting the drawer.

| Endpoint (`/api/v1`)                                           | Permission     |
| -------------------------------------------------------------- | -------------- |
| `GET /pos/terminals`, `/pos/products`                          | `pos.sell`     |
| `POST /pos/terminals`, `PATCH /pos/terminals/:id`              | `pos.manage`   |
| `GET /pos/sessions`, `/pos/sessions/current`, `/:id`           | `pos.sell`     |
| `POST /pos/sessions`, `/:id/cash-movements`, `/:id/close`      | `pos.sell`     |
| `POST /pos/sessions/:id/sales` (discounts need `pos.discount`) | `pos.sell`     |
| `GET /pos/sales`, `/pos/sales/:id`, `/pos/sales/:id/receipt`   | `pos.sell`     |
| `POST /pos/sales/:id/returns` (also needs `pos.sell`)          | `pos.refund`   |
| `GET /reports/pos/summary`                                     | `reports.view` |

Rules:

- A terminal and a cashier can each have only one open session (partial unique indexes). Cashiers
  see only their own sessions and sales. `pos.manage` shows everyone's and can move cash or close
  a session, but only the cashier who opened a session can sell in it.
- A sale, its payments and its `SALE` stock movements commit in one transaction. Stock goes through
  `StockLedgerService`, which locks the balance rows, so concurrent terminals cannot oversell.
- Sales, cash movements and closing lock the session row first, so no sale is missed on closing.
- Prices, names, cost and tax come from the catalog and are copied to the sale. The client sends
  `expectedTotal`; if it differs from the server's total the sale is refused with `CONFLICT`.
- Prices exclude tax. A line discount is an amount taken off the whole line, and tax is charged on
  the discounted amount. Each line is rounded to the currency precision and then added.
- Payments are `CASH`, `CARD` or `MOBILE`. Card and mobile payments are recorded by hand with a
  reference. Only cash may exceed the amount due, and the rest is change.
- Expected cash = opening float + cash sales − cash given back + cash in − cash out. The difference stored on closing
  is counted − expected, so a negative value means missing cash.
- Payments, returns and cash movements are append-only (triggers reject UPDATE/DELETE).
- Receipt numbers are the terminal code plus a sequence per terminal, e.g. `T1-000001`.
- The register closure is stored on `pos_sessions` instead of the separate
  `cash_register_closures` table in the plan, because a session is closed exactly once.

Returns:

- Goods can come back in parts, but never more than was sold. The return, the money and the `RETURN`
  stock movements commit in one transaction, which locks the session and then the sale.
- Staff inspect the goods first. `restock` is sellable again and goes into the warehouse of the
  session; `discard` is not, so it never enters the stock.
- The customer gets back what they paid, with the discount and tax of the line. The till and the API
  use `returnedAmounts` in `@zylvexa/shared-utils`: however a line is split, its returns together give
  back exactly what was paid.
- The money comes from an open session, which may be on another day or terminal than the sale. A cash
  refund cannot be larger than the cash in the drawer. Card and mobile refunds are made outside
  Zylvexa and recorded with a reference.
- `pos.refund` (Owner, Admin, Manager) shows every sale of the member's branches, because the cashier
  who sold the goods may be gone. The money can come from the drawer of another cashier only with
  `pos.manage`.
- A sale and its receipt keep their totals. Returns are listed below them, numbered `T1-R-000001`.

Till (`apps/admin/features/pos`, menu item **POS**):

- The till and the API price a sale with the same function (`priceLine` in `@zylvexa/shared-utils`),
  so the total on screen is the total the server checks.
- A barcode scanner is a keyboard that ends with Enter. The search box looks up the exact barcode or
  SKU, and gets the focus back after every cart change. Enter never completes a payment, because a
  scan into the amount field would do it by accident.
- The cart is kept in the browser per session, so it survives a reload. After a refused sale (price,
  stock or product changed) it is refreshed with `GET /pos/products?variantIds=…`.
- If a sale gets no answer, the till keeps its `Idempotency-Key` and body, also through a reload, and
  offers only to send the same sale again. It cannot be recorded twice.
- Receipts print from the browser and are 72 mm wide, for 80 mm paper.
- The till needs a connection. It cannot sell offline.

Not built yet: exchanges in one step (record a return, then a new sale), and hold/resume.
