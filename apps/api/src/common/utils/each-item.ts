import { type Logger } from '@nestjs/common';
import { ProviderUnavailableError } from '../errors/provider-unavailable.error';

/**
 * Handles items one by one, so one bad item never stops the others, and counts those that were
 * handled. After a business's account at an outside service did not answer, its other items wait
 * for the next run.
 */
export async function eachItem<T extends { id: string; tenantId: string }>(
  items: T[],
  logger: Logger,
  handle: (item: T) => Promise<boolean>,
): Promise<number> {
  const down = new Set<string>();
  let done = 0;
  for (const item of items) {
    if (down.has(item.tenantId)) continue;
    try {
      if (await handle(item)) done++;
    } catch (err) {
      if (err instanceof ProviderUnavailableError) {
        down.add(item.tenantId);
        logger.warn(`No answer about ${item.id}: ${err.message}`);
      } else {
        logger.error({ err, id: item.id }, 'Reconciling failed');
      }
    }
  }
  return done;
}
