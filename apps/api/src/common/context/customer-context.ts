/**
 * Signed-in customer of one store, attached to the request by CustomerAuthGuard. The tenant comes
 * from the storefront host and the session must belong to it, so a customer of one store is
 * nobody at another.
 */
export interface CustomerContext {
  tenantId: string;
  /** Currency of the store. */
  currency: string;
  customerId: string;
  sessionId: string;
}
