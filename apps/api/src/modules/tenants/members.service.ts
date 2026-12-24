import { Injectable } from '@nestjs/common';
import { type MemberDto, type PermissionKey } from '@zylvexa/contracts';
import { canAccessBranch, type TenantContext } from '../../common/context/tenant-context';
import { AppException } from '../../common/errors/app.exception';
import { PrismaService, type Tx } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { assertCanGrantRoles } from '../roles/permission-policy';
import { RolesService } from '../roles/roles.service';
import { EntitlementsService } from '../subscriptions/entitlements.service';

const memberInclude = {
  user: { select: { email: true, name: true } },
  roles: {
    include: {
      role: {
        select: {
          id: true,
          name: true,
          allBranches: true,
          permissions: { select: { permission: { select: { key: true } } } },
        },
      },
    },
  },
  branches: { include: { branch: { select: { id: true, name: true } } } },
} as const;

@Injectable()
export class MembersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly roles: RolesService,
    private readonly audit: AuditService,
    private readonly entitlements: EntitlementsService,
  ) {}

  async list(ctx: TenantContext): Promise<MemberDto[]> {
    const rows = await this.prisma.tenantMembership.findMany({
      where: { tenantId: ctx.tenantId },
      include: memberInclude,
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((m) => this.toDto(m));
  }

  async updateStatus(
    ctx: TenantContext,
    memberId: string,
    status: 'ACTIVE' | 'SUSPENDED',
  ): Promise<MemberDto> {
    const member = await this.loadManageable(ctx, memberId);
    return this.prisma.transaction(async (tx) => {
      if (status === 'SUSPENDED') await this.assertNotLastOwner(tx, ctx.tenantId, member.id);
      if (status === 'ACTIVE' && member.status !== 'ACTIVE') {
        await this.entitlements.assertRoom(tx, ctx.tenantId, 'users');
      }
      const updated = await tx.tenantMembership.update({
        where: { id: member.id },
        data: { status },
        include: memberInclude,
      });
      await this.audit.record(
        {
          action: `member.${status === 'SUSPENDED' ? 'suspended' : 'reactivated'}`,
          entityType: 'membership',
          entityId: member.id,
        },
        tx,
      );
      return this.toDto(updated);
    });
  }

  async setRoles(ctx: TenantContext, memberId: string, roleIds: string[]): Promise<MemberDto> {
    if (roleIds.length === 0) throw AppException.badRequest('A member needs at least one role');
    const member = await this.loadManageable(ctx, memberId);
    const granted = await this.roles.resolveRoles(ctx.tenantId, roleIds);
    assertCanGrantRoles(ctx, granted);
    const { roles } = granted;

    return this.prisma.transaction(async (tx) => {
      if (!roles.some((r) => r.name === 'Owner' && r.isSystem)) {
        await this.assertNotLastOwner(tx, ctx.tenantId, member.id);
      }
      await tx.membershipRole.deleteMany({
        where: { tenantId: ctx.tenantId, membershipId: member.id },
      });
      await tx.membershipRole.createMany({
        data: roleIds.map((roleId) => ({
          tenantId: ctx.tenantId,
          membershipId: member.id,
          roleId,
        })),
      });
      await this.audit.record(
        {
          action: 'member.roles_changed',
          entityType: 'membership',
          entityId: member.id,
          metadata: { roles: roles.map((r) => r.name) },
        },
        tx,
      );
      return this.toDto(
        await tx.tenantMembership.findUniqueOrThrow({
          where: { id: member.id },
          include: memberInclude,
        }),
      );
    });
  }

  async setBranches(ctx: TenantContext, memberId: string, branchIds: string[]): Promise<MemberDto> {
    const member = await this.loadManageable(ctx, memberId);
    await this.assertBranchesGrantable(ctx, branchIds);
    return this.prisma.transaction(async (tx) => {
      await tx.membershipBranch.deleteMany({
        where: { tenantId: ctx.tenantId, membershipId: member.id },
      });
      await tx.membershipBranch.createMany({
        data: branchIds.map((branchId) => ({
          tenantId: ctx.tenantId,
          membershipId: member.id,
          branchId,
        })),
      });
      await this.audit.record(
        {
          action: 'member.branches_changed',
          entityType: 'membership',
          entityId: member.id,
          metadata: { branchIds },
        },
        tx,
      );
      return this.toDto(
        await tx.tenantMembership.findUniqueOrThrow({
          where: { id: member.id },
          include: memberInclude,
        }),
      );
    });
  }

  /** Branches must belong to the tenant and the actor must have access to each of them. */
  async assertBranchesGrantable(
    ctx: TenantContext,
    branchIds: string[],
    client: Tx | PrismaService = this.prisma,
  ) {
    if (branchIds.length === 0) return;
    const count = await client.branch.count({
      where: { tenantId: ctx.tenantId, id: { in: branchIds } },
    });
    if (count !== branchIds.length)
      throw AppException.badRequest('One or more branches do not exist');
    if (branchIds.some((id) => !canAccessBranch(ctx, id))) {
      throw AppException.forbidden('You cannot grant access to branches you cannot access');
    }
  }

  /** Members cannot change themselves or anyone with permissions or branches that they lack. */
  private async loadManageable(ctx: TenantContext, memberId: string) {
    const member = await this.prisma.tenantMembership.findFirst({
      where: { id: memberId, tenantId: ctx.tenantId },
      include: memberInclude,
    });
    if (!member) throw AppException.notFound('Member');
    if (member.id === ctx.membershipId)
      throw AppException.forbidden('You cannot change your own membership');
    assertCanGrantRoles(ctx, {
      permissions: member.roles.flatMap((r) =>
        r.role.permissions.map((p) => p.permission.key as PermissionKey),
      ),
      allBranches: member.roles.some((r) => r.role.allBranches),
    });
    if (member.branches.some((b) => !canAccessBranch(ctx, b.branch.id))) {
      throw AppException.forbidden('This member works in branches you cannot access');
    }
    return member;
  }

  private async assertNotLastOwner(tx: Tx, tenantId: string, membershipId: string) {
    // One at a time: two owners who remove each other must not both succeed.
    await tx.$queryRaw`SELECT id FROM tenants WHERE id = ${tenantId}::uuid FOR NO KEY UPDATE`;
    const owners = await tx.membershipRole.findMany({
      where: {
        tenantId,
        role: { name: 'Owner', isSystem: true },
        membership: { status: 'ACTIVE' },
      },
      select: { membershipId: true },
    });
    if (owners.length === 1 && owners[0].membershipId === membershipId) {
      throw AppException.conflict('A business must keep at least one active owner');
    }
  }

  private toDto(m: {
    id: string;
    userId: string;
    status: 'ACTIVE' | 'SUSPENDED';
    createdAt: Date;
    user: { email: string; name: string };
    roles: { role: { id: string; name: string; allBranches: boolean } }[];
    branches: { branch: { id: string; name: string } }[];
  }): MemberDto {
    return {
      id: m.id,
      userId: m.userId,
      email: m.user.email,
      name: m.user.name,
      status: m.status,
      allBranches: m.roles.some((r) => r.role.allBranches),
      roles: m.roles.map((r) => ({ id: r.role.id, name: r.role.name })),
      branches: m.branches.map((b) => ({ id: b.branch.id, name: b.branch.name })),
      createdAt: m.createdAt.toISOString(),
    };
  }
}
