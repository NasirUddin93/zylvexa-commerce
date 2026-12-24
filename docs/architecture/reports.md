# Reports

Read-only figures about sales, money and stock. The `reports` module owns no tables.

| Endpoint (`/api/v1`)                                     | Shows                                                           | CSV |
| -------------------------------------------------------- | --------------------------------------------------------------- | --- |
| `GET /reports/sales?groupBy=day\|month\|branch\|channel` | sales, revenue, cost and gross profit; also the profit and loss | yes |
| `GET /reports/products`                                  | best sellers by revenue, units or profit                        | yes |
| `GET /reports/customers`                                 | what online customers bought                                    | yes |
| `GET /reports/payments`                                  | money received and refunded per method                          | yes |
| `GET /reports/stock-value`, `/stock-value/products`      | what the stock is worth now                                     | yes |
| `GET /reports/stock-movements`                           | opening stock, changes and closing stock per product            | yes |

All need `reports.view`; customers also need `customers.read`. Members who are limited to branches see only the
warehouses of those branches. The [purchase](purchasing.md) and [POS register](pos.md) reports belong to their
own modules. Low stock is `GET /inventory/balances?lowStock=true`.

## Periods

`from` and `to` are days (`YYYY-MM-DD`), both included, in the **time zone of the business**. A period is at
most five years, or one year when grouped by day.

## When something counts

`salesFacts` (`apps/api/src/modules/reports/sales-facts.ts`) is the only definition of a sale. Every sales report
adds up its rows, so their totals always agree.

| Event                                     | Effect, on the day it happens                                                     |
| ----------------------------------------- | --------------------------------------------------------------------------------- |
| POS sale                                  | revenue and cost                                                                  |
| Online order **shipped**                  | revenue, delivery fee and cost: the goods leave the stock ledger at the same time |
| Delivery failed                           | the revenue is taken back; the cost stays until the goods are back in stock       |
| Return received, online or at the counter | less revenue for all goods; less cost only for those put back into stock          |
| Refund beyond the value of returned goods | less revenue, e.g. a refunded delivery fee or goodwill                            |

- **Revenue** = gross sales − discounts − returns + delivery fees − other refunds. Tax is separate.
- **Gross profit** = revenue − cost of goods. Rent, salaries and courier charges are not recorded, so there is no
  net profit.
- **Cost** is the cost price saved with each sale, so later changes do not alter old reports. Units sold without a
  cost price are counted in `uncostedQuantity` and shown as a warning.
- An order loses the larger of returned goods and refunded money. It does not matter which comes first, or
  whether the refund is linked to the return. A refunded second payment changes nothing.
- An order that was cancelled before shipping never appears.
- **Payments** count when the money moved, so they differ from the sales of the same days.
- **Stock value** uses today's cost prices, because the ledger does not store costs. It has no history. Goods
  between warehouses are shown separately.
- Amounts in different currencies are never added together.

## CSV

`format=csv` returns the whole report. Text that a spreadsheet would run as a formula is disarmed, every download is
written to the audit log (`report.exported`), and a file with more than 50,000 rows is refused instead of cut
off.

With 100,000 sales in two years, every report took less than two seconds on a developer laptop. The plan suggests
background jobs for large reports; they can be added when a business outgrows this.
