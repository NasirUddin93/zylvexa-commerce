import { HttpStatus } from '@nestjs/common';
import { type PermissionKey, type SubscriptionStateDto } from '@zylvexa/contracts';
import { AppException } from '../errors/app.exception';

/** Authenticated identity, attached to the request by the JWT strategy. */
export interface AuthUser {
  userId: string;
  sessionId: string;
  email: string;
}

/**
 * Resolved tenant authorization context. Built only from the user's active membership:
 * a tenant id sent by the browser is merely a *selection* and is always re-validated.
 */
export interface TenantContext {
  tenantId: string;
  membershipId: string;
  userId: string;
  permissions: ReadonlySet<PermissionKey>;
  /** True when any assigned role grants access to every branch. */
  allBranches: boolean;
  /** Explicit branch grants (ignored when allBranches is true). */
  branchIds: readonly string[];
  subscription: SubscriptionStateDto;
}

export function hasPermission(ctx: TenantContext, permission: PermissionKey): boolean {
  return ctx.permissions.has(permission);
}

export function canAccessBranch(ctx: TenantContext, branchId: string): boolean {
  return ctx.allBranches || ctx.branchIds.includes(branchId);
}

export function assertBranchAccess(ctx: TenantContext, branchId: string): void {
  if (!canAccessBranch(ctx, branchId)) {
    throw new AppException(
      'BRANCH_ACCESS_DENIED',
      'You do not have access to this branch',
      HttpStatus.FORBIDDEN,
    );
  }
}

/** Prisma `where` fragment restricting a branch-owned query to accessible branches. */
export function branchScope(ctx: TenantContext): { in: string[] } | undefined {
  return ctx.allBranches ? undefined : { in: [...ctx.branchIds] };
}
