import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import {
  ALL_PERMISSIONS,
  PERMISSION_DESCRIPTIONS,
  type PermissionKey,
  type RoleDto,
  SYSTEM_ROLES,
} from '@zylvexa/contracts';
import { type TenantContext } from '../../common/context/tenant-context';
import { AppException } from '../../common/errors/app.exception';
import { PrismaService, type Tx } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { type CreateRoleDto, type UpdateRoleDto } from './dto/role.dto';
import { assertCanGrant, assertCanGrantRoles } from './permission-policy';

const roleInclude = {
  permissions: { include: { permission: { select: { key: true } } } },
} as const;

type RoleRow = {
  id: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  allBranches: boolean;
  permissions: { permission: { key: string } }[];
};

export function toRoleDto(role: RoleRow): RoleDto {
  return {
    id: role.id,
    name: role.name,
    description: role.description,
    isSystem: role.isSystem,
    allBranches: role.allBranches,
    permissions: role.permissions.map((p) => p.permission.key as PermissionKey).sort(),
  };
}

@Injectable()
export class RolesService implements OnApplicationBootstrap {
  private readonly logger = new Logger(RolesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Keeps the global permission catalog in sync with @zylvexa/contracts. */
  async onApplicationBootstrap(): Promise<void> {
    await this.syncPermissionCatalog();
  }

  async syncPermissionCatalog(): Promise<void> {
    for (const key of ALL_PERMISSIONS) {
      await this.prisma.permission.upsert({
        where: { key },
        create: { key, description: PERMISSION_DESCRIPTIONS[key] },
        update: { description: PERMISSION_DESCRIPTIONS[key] },
      });
    }
    this.logger.log(`Permission catalog synced (${ALL_PERMISSIONS.length} permissions)`);
  }

  /** Creates the default system roles for a new tenant. Returns role ids by name. */
  async createSystemRoles(tx: Tx, tenantId: string): Promise<Map<string, string>> {
    const permissions = await tx.permission.findMany();
    const idByKey = new Map(permissions.map((p) => [p.key, p.id]));
    const ids = new Map<string, string>();
    for (const def of SYSTEM_ROLES) {
      const role = await tx.role.create({
        data: {
          tenantId,
          name: def.name,
          description: def.description,
          isSystem: true,
          allBranches: def.allBranches,
          permissions: {
            create: def.permissions
              .filter((k) => idByKey.has(k))
              .map((k) => ({ permissionId: idByKey.get(k)! })),
          },
        },
      });
      ids.set(def.name, role.id);
    }
    return ids;
  }

  listPermissions() {
    return this.prisma.permission.findMany({
      orderBy: { key: 'asc' },
      select: { key: true, description: true },
    });
  }

  async list(ctx: TenantContext): Promise<RoleDto[]> {
    const roles = await this.prisma.role.findMany({
      where: { tenantId: ctx.tenantId },
      include: roleInclude,
      orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
    });
    return roles.map(toRoleDto);
  }

  async get(ctx: TenantContext, id: string): Promise<RoleDto> {
    const role = await this.prisma.role.findFirst({
      where: { id, tenantId: ctx.tenantId },
      include: roleInclude,
    });
    if (!role) throw AppException.notFound('Role');
    return toRoleDto(role);
  }

  async create(ctx: TenantContext, dto: CreateRoleDto): Promise<RoleDto> {
    assertCanGrant(ctx, dto.permissions);
    if (dto.allBranches && !ctx.allBranches) {
      throw AppException.forbidden('Only all-branch members can create all-branch roles');
    }
    return this.prisma.transaction(async (tx) => {
      const permissionIds = await this.permissionIds(tx, dto.permissions);
      const role = await tx.role.create({
        data: {
          tenantId: ctx.tenantId,
          name: dto.name,
          description: dto.description,
          allBranches: dto.allBranches ?? false,
          permissions: { create: permissionIds.map((permissionId) => ({ permissionId })) },
        },
        include: roleInclude,
      });
      await this.audit.record(
        {
          action: 'role.created',
          entityType: 'role',
          entityId: role.id,
          metadata: { name: role.name, permissions: dto.permissions },
        },
        tx,
      );
      return toRoleDto(role);
    });
  }

  async update(ctx: TenantContext, id: string, dto: UpdateRoleDto): Promise<RoleDto> {
    const existing = await this.get(ctx, id);
    if (existing.isSystem) throw AppException.conflict('System roles cannot be modified');
    assertCanGrantRoles(ctx, existing);
    if (dto.permissions) assertCanGrant(ctx, dto.permissions);
    if (dto.allBranches && !ctx.allBranches) {
      throw AppException.forbidden('Only all-branch members can create all-branch roles');
    }

    return this.prisma.transaction(async (tx) => {
      if (dto.permissions) {
        const permissionIds = await this.permissionIds(tx, dto.permissions);
        await tx.rolePermission.deleteMany({ where: { roleId: id } });
        await tx.rolePermission.createMany({
          data: permissionIds.map((permissionId) => ({ roleId: id, permissionId })),
        });
      }
      const role = await tx.role.update({
        where: { id },
        data: { name: dto.name, description: dto.description, allBranches: dto.allBranches },
        include: roleInclude,
      });
      await this.audit.record(
        {
          action: 'role.updated',
          entityType: 'role',
          entityId: id,
          metadata: { before: existing.permissions, after: dto.permissions },
        },
        tx,
      );
      return toRoleDto(role);
    });
  }

  async remove(ctx: TenantContext, id: string): Promise<void> {
    const existing = await this.get(ctx, id);
    if (existing.isSystem) throw AppException.conflict('System roles cannot be deleted');
    const assigned = await this.prisma.membershipRole.count({
      where: { tenantId: ctx.tenantId, roleId: id },
    });
    if (assigned > 0)
      throw AppException.conflict('Role is assigned to members; reassign them first');
    await this.prisma.transaction(async (tx) => {
      await tx.role.delete({ where: { id } });
      await this.audit.record(
        {
          action: 'role.deleted',
          entityType: 'role',
          entityId: id,
          metadata: { name: existing.name },
        },
        tx,
      );
    });
  }

  /** Validates that roles belong to the tenant and returns their combined permissions. */
  async resolveRoles(
    tenantId: string,
    roleIds: string[],
    client: Tx | PrismaService = this.prisma,
  ) {
    const roles = await client.role.findMany({
      where: { tenantId, id: { in: roleIds } },
      include: roleInclude,
    });
    if (roles.length !== new Set(roleIds).size)
      throw AppException.badRequest('One or more roles do not exist');
    const permissions = new Set<PermissionKey>();
    roles.forEach((r) =>
      r.permissions.forEach((p) => permissions.add(p.permission.key as PermissionKey)),
    );
    return { roles, permissions, allBranches: roles.some((r) => r.allBranches) };
  }

  private async permissionIds(tx: Tx, keys: PermissionKey[]): Promise<string[]> {
    const rows = await tx.permission.findMany({
      where: { key: { in: keys } },
      select: { id: true },
    });
    return rows.map((r) => r.id);
  }
}
