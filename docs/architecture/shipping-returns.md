# Delivery, couriers and returns

What happens to the goods of an [online order](online-orders.md) after packing: who carries them, what
delivery costs, and how they come back.

| Endpoint (`/api/v1`)                                                      | Access                          |
| ------------------------------------------------------------------------- | ------------------------------- |
| `GET`, `PUT /online-store` (zones, return days), `/courier-account`       | `tenant.manage`                 |
| `GET /shipments`, `/shipments/couriers`, `/returns`                       | `orders.read`                   |
| `POST /orders/:id/shipments`, `…/:shipmentId/cancel`                      | `orders.manage`, idempotent     |
| `POST /orders/:id/shipments/:shipmentId/check`                            | `orders.manage`                 |
| `POST /orders/:id/returns`, `…/:returnId/decision`, `/receive`, `/cancel` | `orders.manage`, idempotent     |
| `POST /storefront/orders/:id/returns`                                     | Customer: own order, idempotent |

## Tables

| Table                | Holds                                                                  |
| -------------------- | ---------------------------------------------------------------------- |
| `delivery_zones`     | places with their own delivery fee                                     |
| `courier_accounts`   | the Steadfast keys of a business, encrypted like the payment passwords |
| `shipments`          | parcels; a partial unique index allows one open parcel per order       |
| `shipment_events`    | every change of a parcel; append-only                                  |
| `order_returns`      | goods coming back: reason, status, the store's answer                  |
| `order_return_items` | how many were expected, put back into stock and discarded              |

## Delivery fee

`deliveryFeeFor` in `@zylvexa/shared-utils` decides: the zone that lists the city, otherwise the zone
that lists the district, otherwise the fee of the store. Upper and lower case do not matter. The checkout page and the
API use the same function, and the API refuses the order if the totals differ.

## Shipments

```
BOOKING → BOOKED → IN_TRANSIT → DELIVERED
   │         │          ├→ PARTLY_DELIVERED → DELIVERED
   │         │          └→ RETURNED
   ├→ REFUSED└→ CANCELLED
```

- **Steadfast** parcels are booked from an order that is `READY_TO_SHIP`. Any **other** courier or an own
  rider is only written down, with an optional tracking number and link.
- Booking does not move stock. Staff press "Mark as shipped" when they hand the parcel over.
- An unpaid cash-on-delivery order is booked with its total as the amount to collect; a paid one with 0.
- The shipment is saved **before** it is booked. If the answer is lost it stays `BOOKING`, is shown as
  "Check needed" and is looked up by its reference. It is **never booked again by itself**.
- An order with an open shipment cannot be cancelled. Cancel the parcel in the Steadfast panel first, then
  the shipment here: this app cannot cancel at Steadfast.
- What the courier reports moves the order on: delivered → `DELIVERED`, brought back → `FAILED`. It is written
  under the row lock of the order, so repeated or simultaneous answers change it once.
- Recording the collected cash stays a separate step, because couriers pay it out later.

The worker (`shipping-queue`, every 5 minutes) asks about each open Steadfast parcel every 30 minutes, for
60 days. "Check now" asks at once. There is no webhook.

## Returns

```
REQUESTED → APPROVED → RECEIVED
    └→ REJECTED  └→ CANCELLED
```

- Customers can ask for a return while `returnDays` have not passed since the delivery. The default is
  **0: only staff create returns**. Staff accept or reject, with a message that the customer gets by email.
- Staff can also record a return themselves, and take back the parcel of a `FAILED` order.
- Only on receipt, after inspection, does staff say per product how many go **back into stock** and how many are
  **not sellable**. Nothing is restocked automatically. What is left out counts as missing.
- Restocked goods are a `RETURN` movement in the stock ledger. The order becomes `PARTIALLY_RETURNED` or
  `RETURNED`; a `FAILED` order stays `FAILED`.
- All returns together can never exceed what was ordered. Open ones already count.
- **A return never sends money.** The refund form suggests the value of the returned goods, without the
  delivery fee, and links the refund to the return ([refunds](payments.md#refunds)).
- Internal notes are never shown to customers.

## Setting up Steadfast

1. `CREDENTIALS_ENCRYPTION_KEY` must be set for the API and the worker, except in development.
2. The business enters its API key and secret key in **Settings → Courier**. When booking is on, the API
   asks Steadfast for the balance first, and saves nothing if the keys are wrong. They are never shown again.
3. Steadfast has **no test mode**: every booking is a real parcel. Without an account, use the
   [fake courier](../deployment/local-development.md#a-courier-without-an-account).

**Not verified yet:** Steadfast publishes no official API reference that we could find. The adapter
follows open-source clients and is tested against a fake courier. Before going live, book one real parcel and check
the amount to collect, the tracking link and the status, then cancel it in the panel.

## Another courier

Implement `CourierAdapter` in `modules/shipments/couriers` and add it to the `Courier` enum.
`ShipmentsService` and `CourierAccountsService` know only Steadfast today, so they must then choose the
adapter by `shipments.courier`.
