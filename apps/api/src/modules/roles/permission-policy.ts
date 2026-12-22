import { type PermissionKey } from '@zylvexa/contracts';
import { type TenantContext } from '../../common/context/tenant-context';
import { AppException } from '../../common/errors/app.exception';

/**
 * Anti-escalation rule: an actor may only grant (or manage holders of) permissions they hold.
 * Pure function so it can be unit tested in isolation.
 */
export function ungrantablePermissions(
  actor: Pick<TenantContext, 'permissions'>,
  requested: Iterable<PermissionKey>,
): PermissionKey[] {
  return [...new Set(requested)].filter((p) => !actor.permissions.has(p));
}

export function assertCanGrant(
  actor: Pick<TenantContext, 'permissions'>,
  requested: Iterable<PermissionKey>,
): void {
  const missing = ungrantablePermissions(actor, requested);
  if (missing.length > 0) {
    throw AppException.forbidden('You cannot grant permissions that you do not hold');
  }
}
