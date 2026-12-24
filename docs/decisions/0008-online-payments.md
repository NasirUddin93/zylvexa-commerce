# 0008: Online payments

**Decision**: every business connects its own merchant account, and shoppers pay on the provider's
hosted page. Callbacks and redirects are only a reason to ask the provider: the result always comes from
its API and is written under the row lock of the order. Refunds are saved before they are requested and
never repeated automatically. **Why**: holding other people's money needs a licence, hosted pages keep
card data away from us, and a signed callback can still be old, repeated or out of order. **Consequences**:
merchant passwords must be stored encrypted, and losing `CREDENTIALS_ENCRYPTION_KEY` means every business
enters its password again; each callback costs a request to the provider; a refund whose answer was lost
needs a person to look it up.
