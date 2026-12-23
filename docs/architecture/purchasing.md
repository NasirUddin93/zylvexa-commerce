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
