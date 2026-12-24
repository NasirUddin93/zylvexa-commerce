import { Injectable } from '@nestjs/common';
import { type Branch } from '@prisma/client';
import { type BranchDto } from '@zylvexa/contracts';
import {
  assertBranchAccess,
  branchScope,
  type TenantContext,
} from '../../common/context/tenant-context';
import { AppException } from '../../common/errors/app.exception';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { type CreateBranchDto, type UpdateBranchDto } from './dto/branch.dto';
import { EntitlementsService } from '../subscriptions/entitlements.service';

export function toBranchDto(b: Branch): BranchDto {
  return {
    id: b.id,
    name: b.name,
    code: b.code,
    phone: b.phone,
    address: b.address,
    isActive: b.isActive,
    createdAt: b.createdAt.toISOString(),
  };
}

@Injectable()
export class BranchesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly entitlements: EntitlementsService,
  ) {}

  /** Lists only the branches the member can access. */
  async list(ctx: TenantContext): Promise<BranchDto[]> {
    const rows = await this.prisma.branch.findMany({
      where: { tenantId: ctx.tenantId, id: branchScope(ctx) },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map(toBranchDto);
  }

  async get(ctx: TenantContext, id: string): Promise<BranchDto> {
    const branch = await this.prisma.branch.findFirst({ where: { id, tenantId: ctx.tenantId } });
    if (!branch) throw AppException.notFound('Branch');
    assertBranchAccess(ctx, branch.id);
    return toBranchDto(branch);
  }

  async create(ctx: TenantContext, dto: CreateBranchDto): Promise<BranchDto> {
    return this.prisma.transaction(async (tx) => {
      await this.entitlements.assertRoom(tx, ctx.tenantId, 'branches');
      const branch = await tx.branch.create({ data: { ...dto, tenantId: ctx.tenantId } });
      // A member without all-branch access gets access to branches they create.
      if (!ctx.allBranches) {
        await tx.membershipBranch.create({
          data: { tenantId: ctx.tenantId, membershipId: ctx.membershipId, branchId: branch.id },
        });
      }
      await this.audit.record(
        {
          action: 'branch.created',
          entityType: 'branch',
          entityId: branch.id,
          metadata: { ...dto },
        },
        tx,
      );
      return toBranchDto(branch);
    });
  }

  async update(ctx: TenantContext, id: string, dto: UpdateBranchDto): Promise<BranchDto> {
    const before = await this.get(ctx, id);
    return this.prisma.transaction(async (tx) => {
      if (dto.isActive && !before.isActive) {
        await this.entitlements.assertRoom(tx, ctx.tenantId, 'branches');
      }
      const branch = await tx.branch.update({ where: { id }, data: dto });
      await this.audit.record(
        { action: 'branch.updated', entityType: 'branch', entityId: id, metadata: { ...dto } },
        tx,
      );
      return toBranchDto(branch);
    });
  }
}
