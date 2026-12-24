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

/** A member limited to some branches must not hand out access to all of them. */
export function assertCanGrantRoles(
  actor: Pick<TenantContext, 'permissions' | 'allBranches'>,
  granted: { permissions: Iterable<PermissionKey>; allBranches: boolean },
): void {
  assertCanGrant(actor, granted.permissions);
  if (granted.allBranches && !actor.allBranches) {
    throw AppException.forbidden('You cannot grant access to branches you cannot access');
  }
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
