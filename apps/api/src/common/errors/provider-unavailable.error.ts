/**
 * An outside service, such as a payment provider or a courier, could not be reached or gave no
 * usable answer. So the result is unknown: the request may or may not have been carried out.
 */
export class ProviderUnavailableError extends Error {}
