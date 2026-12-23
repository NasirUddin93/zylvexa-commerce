import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { type AuditLogDto, PERMISSIONS } from '@zylvexa/contracts';
import { CurrentTenant, RequirePermissions } from '../../common/decorators/auth.decorators';
import { type TenantContext } from '../../common/context/tenant-context';
import { Paginated } from '../../common/http/paginated';
import { PrismaService } from '../../database/prisma.service';
import { ListAuditLogsDto } from './dto/list-audit-logs.dto';

@ApiTags('Audit logs')
@Controller('audit-logs')
export class AuditLogsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.AUDIT_READ)
  async list(
    @CurrentTenant() ctx: TenantContext,
    @Query() q: ListAuditLogsDto,
  ): Promise<Paginated<AuditLogDto>> {
    const { page, pageSize, skip, take } = q.pagination;
    const sort = q.sortOrder ?? 'desc';
    const where = {
      tenantId: ctx.tenantId,
      action: q.action,
      entityType: q.entityType,
      entityId: q.entityId,
      actorId: q.actorId,
      createdAt:
        q.from || q.to
          ? { gte: q.from ? new Date(q.from) : undefined, lte: q.to ? new Date(q.to) : undefined }
          : undefined,
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        orderBy: [{ createdAt: sort }, { id: sort }],
        skip,
        take,
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    const actorIds = [...new Set(rows.map((r) => r.actorId).filter((id): id is string => !!id))];
    const actors = await this.prisma.user.findMany({
      where: { id: { in: actorIds } },
      select: { id: true, email: true },
    });
    const emails = new Map(actors.map((a) => [a.id, a.email]));

    return new Paginated(
      rows.map((r) => ({
        id: r.id,
        actorId: r.actorId,
        actorEmail: r.actorId ? (emails.get(r.actorId) ?? null) : null,
        action: r.action,
        entityType: r.entityType,
        entityId: r.entityId,
        metadata: r.metadata as Record<string, unknown>,
        ip: r.ip,
        createdAt: r.createdAt.toISOString(),
      })),
      page,
      pageSize,
      total,
    );
  }
}
