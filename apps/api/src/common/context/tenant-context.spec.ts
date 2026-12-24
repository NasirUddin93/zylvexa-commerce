import {
  assertBranchAccess,
  branchScope,
  canAccessBranch,
  type TenantContext,
} from './tenant-context';

const ctx = (allBranches: boolean, branchIds: string[] = []): TenantContext => ({
  subscription: { status: 'ACTIVE', periodEnd: '', readOnlyFrom: '' },
  tenantId: 't',
  membershipId: 'm',
  userId: 'u',
  permissions: new Set(),
  allBranches,
  branchIds,
});

describe('branch authorization', () => {
  it('grants all-branch members every branch', () => {
    expect(canAccessBranch(ctx(true), 'any')).toBe(true);
    expect(branchScope(ctx(true))).toBeUndefined();
  });

  it('restricts other members to explicit grants', () => {
    const c = ctx(false, ['b1']);
    expect(canAccessBranch(c, 'b1')).toBe(true);
    expect(canAccessBranch(c, 'b2')).toBe(false);
    expect(branchScope(c)).toEqual({ in: ['b1'] });
    expect(() => assertBranchAccess(c, 'b2')).toThrow('You do not have access to this branch');
  });

  it('gives a member with no grants no branches (fail closed)', () => {
    expect(branchScope(ctx(false))).toEqual({ in: [] });
  });
});
