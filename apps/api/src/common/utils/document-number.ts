import { type Tx } from '../../database/prisma.service';

/**
 * Next per-tenant document number, e.g. "TRF-000001". Runs in the caller's transaction, so
 * a rolled-back operation does not use up a number.
 */
export async function nextDocumentNumber(
  tx: Tx,
  tenantId: string,
  key: string,
  prefix: string,
): Promise<string> {
  const rows = await tx.$queryRaw<{ value: number }[]>`
    INSERT INTO tenant_counters (tenant_id, key, value) VALUES (${tenantId}::uuid, ${key}, 1)
    ON CONFLICT (tenant_id, key) DO UPDATE SET value = tenant_counters.value + 1
    RETURNING value`;
  return `${prefix}-${String(rows[0].value).padStart(6, '0')}`;
}
