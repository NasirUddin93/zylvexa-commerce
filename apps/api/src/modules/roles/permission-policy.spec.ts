import { ALL_PERMISSIONS, PERMISSIONS, type PermissionKey, SYSTEM_ROLES } from '@zylvexa/contracts';
import { assertCanGrant, ungrantablePermissions } from './permission-policy';

const actor = (...p: PermissionKey[]) => ({ permissions: new Set(p) });
const role = (name: string) => SYSTEM_ROLES.find((r) => r.name === name)!;

describe('permission policy', () => {
  it('lists permissions the actor does not hold', () => {
    expect(
      ungrantablePermissions(actor(PERMISSIONS.PRODUCTS_READ), [
        PERMISSIONS.PRODUCTS_READ,
        PERMISSIONS.ORDERS_REFUND,
      ]),
    ).toEqual([PERMISSIONS.ORDERS_REFUND]);
  });

  it('blocks privilege escalation', () => {
    expect(() =>
      assertCanGrant(actor(PERMISSIONS.ROLES_MANAGE), [PERMISSIONS.INVENTORY_ADJUST]),
    ).toThrow('You cannot grant permissions that you do not hold');
    expect(() =>
      assertCanGrant(actor(PERMISSIONS.ROLES_MANAGE, PERMISSIONS.INVENTORY_ADJUST), [
        PERMISSIONS.INVENTORY_ADJUST,
      ]),
    ).not.toThrow();
  });
});

describe('system roles', () => {
  it('gives the owner every permission', () => {
    expect(new Set(role('Owner').permissions)).toEqual(new Set(ALL_PERMISSIONS));
  });

  it('keeps subscription management owner-only', () => {
    expect(role('Admin').permissions).not.toContain(PERMISSIONS.SUBSCRIPTION_MANAGE);
  });

  it('does not let cashiers refund, adjust stock or manage staff', () => {
    const cashier = role('Cashier').permissions;
    expect(cashier).toContain(PERMISSIONS.POS_SELL);
    expect(cashier).not.toContain(PERMISSIONS.POS_DISCOUNT);
    expect(cashier).not.toContain(PERMISSIONS.POS_MANAGE);
    expect(cashier).not.toContain(PERMISSIONS.ORDERS_REFUND);
    expect(cashier).not.toContain(PERMISSIONS.INVENTORY_ADJUST);
    expect(cashier).not.toContain(PERMISSIONS.MEMBERS_MANAGE);
  });

  it('only references known permissions', () => {
    for (const r of SYSTEM_ROLES)
      for (const p of r.permissions) expect(ALL_PERMISSIONS).toContain(p);
  });
});
