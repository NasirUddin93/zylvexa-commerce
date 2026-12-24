import { Injectable } from '@nestjs/common';
import { type PermissionKey } from '@zylvexa/contracts';
import { type TenantContext } from '../../common/context/tenant-context';
import { PrismaService } from '../../database/prisma.service';
import { subscriptionState, toStateDto } from '../subscriptions/subscription-state';

/**
 * Builds the authorization context for (user, tenant) from the database on every request,
 * so suspensions, role changes and branch revocations take effect immediately.
 */
@Injectable()
export class MembershipResolver {
  constructor(private readonly prisma: PrismaService) {}

  async resolve(userId: string, tenantId: string): Promise<TenantContext | null> {
    const membership = await this.prisma.tenantMembership.findFirst({
      where: {
        tenantId,
        userId,
        status: 'ACTIVE',
        tenant: { status: 'ACTIVE' },
        user: { status: 'ACTIVE' },
      },
      select: {
        id: true,
        roles: {
          select: {
            role: {
              select: {
                allBranches: true,
                permissions: { select: { permission: { select: { key: true } } } },
              },
            },
          },
        },
        branches: { select: { branchId: true } },
        tenant: { select: { subscription: true } },
      },
    });
    if (!membership) return null;
    const { subscription } = membership.tenant;
    if (!subscription) throw new Error(`Business ${tenantId} has no subscription`);

    const permissions = new Set<PermissionKey>();
    let allBranches = false;
    for (const { role } of membership.roles) {
      allBranches ||= role.allBranches;
      for (const rp of role.permissions) permissions.add(rp.permission.key as PermissionKey);
    }

    return {
      tenantId,
      membershipId: membership.id,
      userId,
      permissions,
      allBranches,
      branchIds: membership.branches.map((b) => b.branchId),
      subscription: toStateDto(subscriptionState(subscription)),
    };
  }
}
