# 0006: Money representation

**Decision**: `Decimal(19,4)` columns, decimal strings in JSON, BigInt-based arithmetic in
`@zylvexa/shared-utils/money`. Prices use the tenant currency. **Consequences**: no float rounding
errors; clients must not parse money with `parseFloat` for calculations.
