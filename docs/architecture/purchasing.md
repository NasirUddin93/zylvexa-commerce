# Purchasing

```
DRAFT → PENDING_APPROVAL → APPROVED → PARTIALLY_RECEIVED → RECEIVED
  ↑ reject ────┘                              └→ CLOSED (rest not delivered)
```

DRAFT, PENDING_APPROVAL and APPROVED orders can be CANCELLED. Only drafts can be edited.

| Endpoint (`/api/v1`)                                                         | Permission          |
| ---------------------------------------------------------------------------- | ------------------- |
| `GET /suppliers`, `/purchase-orders`, `/goods-receipts`, `/supplier-returns` | `purchases.read`    |
| `POST /suppliers`, `PATCH /suppliers/:id`                                    | `purchases.manage`  |
| `POST /purchase-orders`, `PATCH /purchase-orders/:id`                        | `purchases.manage`  |
| `POST /purchase-orders/:id/submit`, `/cancel`, `/close`                      | `purchases.manage`  |
| `POST /purchase-orders/:id/approve`, `/reject`                               | `purchases.approve` |
| `POST /purchase-orders/:id/receipts`                                         | `purchases.manage`  |
| `POST /goods-receipts/:id/returns`                                           | `purchases.manage`  |
| `GET /supplier-balances`, `/supplier-payments`                               | `purchases.pay`     |
| `POST /supplier-payments`, `/supplier-payments/:id/void`                     | `purchases.pay`     |
| `GET /reports/purchases/summary`, `/reports/purchases/by-product`            | `reports.view`      |

Rules:

- Orders never change stock. A goods receipt writes `RECEIPT` movements and a supplier return writes
  `PURCHASE_RETURN` movements through `StockLedgerService`, in the same transaction as the document.
- The order (or receipt, for returns) row is locked first, so concurrent requests cannot receive
  more than was ordered or return more than was received.
- Totals are calculated on the server. Lines are rounded to the currency precision and then added.
- Receipts copy cost and tax from the order line, and returns copy them from the receipt.
- A return does not reopen the order. Order replacements on a new purchase order.
- Receiving does not change a variant's `costPrice`; the actual cost is kept on the receipt.
- Reports count receipts and returns by the time they were recorded. `from` is inclusive, `to` is
  exclusive, and both need an explicit UTC offset.

Supplier payments:

- What is owed = goods received − goods returned − payments that are not voided, including tax, per
  supplier and currency. Orders that have not been received are not a debt.
- Payments are on account: they are not matched to a purchase order or receipt. Paying more than is
  owed is allowed and shows as a negative balance (an advance).
- Payments are never edited. A wrong one is voided with a reason and recorded again; the voided
  payment stays in the list.
- Balances cover every branch, so they need `purchases.pay`. Owner, Admin and Accountant have it by
  default; Manager does not.
- The currency is always the business currency, and `paidOn` cannot be later than today in the
  business time zone.
- Recording a payment does not move any money. It only records one that was already made.
