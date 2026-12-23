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
  reference; gateways come in Phase 6. Only cash may exceed the amount due, and the rest is change.
- Expected cash = opening float + cash sales + cash in − cash out. The difference stored on closing
  is counted − expected, so a negative value means missing cash.
- Payments and cash movements are append-only (triggers reject UPDATE/DELETE).
- Receipt numbers are the terminal code plus a sequence per terminal, e.g. `T1-000001`.
- The register closure is stored on `pos_sessions` instead of the separate
  `cash_register_closures` table in the plan, because a session is closed exactly once.

Not built yet: returns and refunds, hold/resume, and the admin POS screens.
