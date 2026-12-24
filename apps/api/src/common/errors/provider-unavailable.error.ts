import { AppException } from './app.exception';

/**
 * An outside service, such as a payment provider or a courier, could not be reached or gave no
 * usable answer. So the result is unknown: the request may or may not have been carried out.
 */
export class ProviderUnavailableError extends Error {}

/** For settings: an account that could not be checked is not saved. */
export function notSaved(err: unknown): never {
  if (!(err instanceof ProviderUnavailableError)) throw err;
  throw AppException.conflict(`${err.message}. Nothing was saved`);
}
