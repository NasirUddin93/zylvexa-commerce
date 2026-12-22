import { Injectable } from '@nestjs/common';
import { type Prisma } from '@prisma/client';
import { RequestContext } from '../../common/context/request-context';
import { PrismaService, type Tx } from '../../database/prisma.service';

export interface AuditEntry {
  action: string;
  entityType: string;
  entityId?: string | null;
  tenantId?: string | null;
  actorId?: string | null;
  metadata?: Record<string, unknown>;
}

/**
 * Append-only audit trail. Pass the transaction client for business changes so the audit
 * record commits (or rolls back) together with the change it describes.
 * Never put passwords, tokens or payment secrets in metadata.
 */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(entry: AuditEntry, tx?: Tx): Promise<void> {
    const ctx = RequestContext.get();
    const client = tx ?? this.prisma;
    await client.auditLog.create({
      data: {
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId ?? null,
        tenantId: entry.tenantId ?? ctx?.tenantId ?? null,
        actorId: entry.actorId ?? ctx?.userId ?? null,
        metadata: (entry.metadata ?? {}) as Prisma.InputJsonValue,
        ip: ctx?.ip ?? null,
        userAgent: ctx?.userAgent ?? null,
        correlationId: ctx?.correlationId ?? null,
      },
    });
  }
}
