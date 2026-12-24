import { HttpStatus, Injectable } from '@nestjs/common';
import { type AuthUser, type TenantContext } from '../../common/context/tenant-context';
import { AppException } from '../../common/errors/app.exception';
import { randomToken, sha256 } from '../../common/utils/crypto';
import { PrismaService } from '../../database/prisma.service';
import { OutboxService } from '../../infrastructure/outbox/outbox.service';
import { AuditService } from '../audit-logs/audit.service';
import { assertCanGrant } from '../roles/permission-policy';
import { RolesService } from '../roles/roles.service';
import { type CreateInvitationDto } from './dto/tenant.dto';
import { MembersService } from './members.service';
import { EntitlementsService } from '../subscriptions/entitlements.service';

const INVITATION_TTL_MS = 7 * 24 * 3600 * 1000;

@Injectable()
export class InvitationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly roles: RolesService,
    private readonly members: MembersService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly entitlements: EntitlementsService,
  ) {}

  async create(ctx: TenantContext, dto: CreateInvitationDto) {
    if (dto.roleIds.length === 0) throw AppException.badRequest('Select at least one role');
    const { permissions } = await this.roles.resolveRoles(ctx.tenantId, dto.roleIds);
    assertCanGrant(ctx, permissions);
    const branchIds = dto.branchIds ?? [];
    await this.members.assertBranchesGrantable(ctx, branchIds);

    const existingMember = await this.prisma.tenantMembership.findFirst({
      where: { tenantId: ctx.tenantId, user: { email: dto.email } },
    });
    if (existingMember)
      throw AppException.conflict('This person is already a member of the business');

    return this.prisma.transaction(async (tx) => {
      // A new invitation supersedes any pending one for the same email.
      await tx.invitation.updateMany({
        where: { tenantId: ctx.tenantId, email: dto.email, acceptedAt: null, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.entitlements.assertRoom(tx, ctx.tenantId, 'users');
      const invitation = await tx.invitation.create({
        data: {
          tenantId: ctx.tenantId,
          email: dto.email,
          roleIds: dto.roleIds,
          branchIds,
          invitedById: ctx.userId,
          expiresAt: new Date(Date.now() + INVITATION_TTL_MS),
        },
      });
      await this.outbox.publish(
        tx,
        'invitation.created',
        { invitationId: invitation.id },
        ctx.tenantId,
      );
      await this.audit.record(
        {
          action: 'invitation.created',
          entityType: 'invitation',
          entityId: invitation.id,
          metadata: { email: dto.email },
        },
        tx,
      );
      return this.toDto(invitation);
    });
  }

  async listPending(ctx: TenantContext) {
    const rows = await this.prisma.invitation.findMany({
      where: {
        tenantId: ctx.tenantId,
        acceptedAt: null,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => this.toDto(r));
  }

  async revoke(ctx: TenantContext, id: string) {
    const result = await this.prisma.invitation.updateMany({
      where: { id, tenantId: ctx.tenantId, acceptedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (result.count === 0) throw AppException.notFound('Invitation');
    await this.audit.record({
      action: 'invitation.revoked',
      entityType: 'invitation',
      entityId: id,
    });
  }

  /** Called by the worker when sending the email: rotates the token and returns it once. */
  async issueToken(invitationId: string) {
    const invitation = await this.prisma.invitation.findUnique({
      where: { id: invitationId },
      include: { tenant: { select: { name: true } } },
    });
    if (
      !invitation ||
      invitation.acceptedAt ||
      invitation.revokedAt ||
      invitation.expiresAt < new Date()
    )
      return null;
    const token = randomToken(32);
    await this.prisma.invitation.update({
      where: { id: invitationId },
      data: { tokenHash: sha256(token) },
    });
    return { token, email: invitation.email, tenantName: invitation.tenant.name };
  }

  async accept(user: AuthUser, token: string) {
    const invitation = await this.prisma.invitation.findUnique({
      where: { tokenHash: sha256(token) },
    });
    if (
      !invitation ||
      invitation.acceptedAt ||
      invitation.revokedAt ||
      invitation.expiresAt < new Date()
    ) {
      throw new AppException(
        'TOKEN_INVALID',
        'This invitation is invalid or has expired',
        HttpStatus.BAD_REQUEST,
      );
    }
    if (invitation.email !== user.email.toLowerCase()) {
      throw AppException.forbidden('This invitation was sent to a different email address');
    }

    return this.prisma.transaction(async (tx) => {
      const claimed = await tx.invitation.updateMany({
        where: { id: invitation.id, acceptedAt: null, revokedAt: null },
        data: { acceptedAt: new Date() },
      });
      if (claimed.count === 0) throw AppException.conflict('Invitation was already used');

      const existing = await tx.tenantMembership.findUnique({
        where: { tenantId_userId: { tenantId: invitation.tenantId, userId: user.userId } },
      });
      if (existing) throw AppException.conflict('You are already a member of this business');
      await this.entitlements.assertRoom(tx, invitation.tenantId, 'users');

      // Roles/branches may have been deleted since the invitation was sent: keep only valid ones.
      const roles = await tx.role.findMany({
        where: { tenantId: invitation.tenantId, id: { in: invitation.roleIds } },
        select: { id: true },
      });
      if (roles.length === 0)
        throw AppException.conflict('The roles in this invitation no longer exist');
      const branches = await tx.branch.findMany({
        where: { tenantId: invitation.tenantId, id: { in: invitation.branchIds } },
        select: { id: true },
      });

      const membership = await tx.tenantMembership.create({
        data: {
          tenantId: invitation.tenantId,
          userId: user.userId,
          roles: { create: roles.map((r) => ({ roleId: r.id })) },
          branches: { create: branches.map((b) => ({ branchId: b.id })) },
        },
      });
      await this.audit.record(
        {
          action: 'invitation.accepted',
          entityType: 'membership',
          entityId: membership.id,
          tenantId: invitation.tenantId,
          actorId: user.userId,
        },
        tx,
      );
      return { tenantId: invitation.tenantId, membershipId: membership.id };
    });
  }

  private toDto(i: {
    id: string;
    email: string;
    roleIds: string[];
    branchIds: string[];
    expiresAt: Date;
    createdAt: Date;
  }) {
    return {
      id: i.id,
      email: i.email,
      roleIds: i.roleIds,
      branchIds: i.branchIds,
      expiresAt: i.expiresAt.toISOString(),
      createdAt: i.createdAt.toISOString(),
    };
  }
}
