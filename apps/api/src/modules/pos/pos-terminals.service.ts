import { Injectable } from '@nestjs/common';
import { type PosTerminalDto } from '@zylvexa/contracts';
import { type TenantContext } from '../../common/context/tenant-context';
import { AppException } from '../../common/errors/app.exception';
import { PrismaService, type Tx } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { InventoryAccessService } from '../inventory/inventory-access.service';
import {
  type CreateTerminalDto,
  type ListTerminalsDto,
  type UpdateTerminalDto,
} from './dto/pos.dto';
import { terminalInclude, type TerminalRow, toTerminalDto } from './pos.mapper';

/** Terminals are deactivated, never deleted, so old receipts keep their origin. */
@Injectable()
export class PosTerminalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: InventoryAccessService,
    private readonly audit: AuditService,
  ) {}

  async list(ctx: TenantContext, q: ListTerminalsDto): Promise<PosTerminalDto[]> {
    const rows = await this.prisma.posTerminal.findMany({
      where: {
        tenantId: ctx.tenantId,
        warehouseId: await this.access.warehouseFilter(ctx, q.warehouseId),
      },
      include: terminalInclude,
      orderBy: { code: 'asc' },
    });
    return rows.map(toTerminalDto);
  }

  async create(ctx: TenantContext, dto: CreateTerminalDto): Promise<PosTerminalDto> {
    return this.prisma.transaction(async (tx) => {
      const warehouse = await this.access.warehouse(ctx, dto.warehouseId, tx);
      if (!warehouse.isActive) throw AppException.badRequest('Warehouse is inactive');
      const terminal = await tx.posTerminal.create({
        data: { ...dto, tenantId: ctx.tenantId },
        include: terminalInclude,
      });
      await this.audit.record(
        {
          action: 'pos_terminal.created',
          entityType: 'pos_terminal',
          entityId: terminal.id,
          metadata: { ...dto },
        },
        tx,
      );
      return toTerminalDto(terminal);
    });
  }

  async update(ctx: TenantContext, id: string, dto: UpdateTerminalDto): Promise<PosTerminalDto> {
    return this.prisma.transaction(async (tx) => {
      const current = await this.lock(tx, ctx, id);
      if (dto.isActive === false && current.sessions.length > 0) {
        throw AppException.conflict('Close the open session before deactivating this terminal');
      }
      const terminal = await tx.posTerminal.update({
        where: { id },
        data: { name: dto.name, isActive: dto.isActive },
        include: terminalInclude,
      });
      await this.audit.record(
        {
          action: 'pos_terminal.updated',
          entityType: 'pos_terminal',
          entityId: id,
          metadata: { ...dto },
        },
        tx,
      );
      return toTerminalDto(terminal);
    });
  }

  /** Row-locks the terminal, so opening a session and deactivating it cannot overlap. */
  async lock(tx: Tx, ctx: TenantContext, id: string): Promise<TerminalRow> {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM pos_terminals WHERE id = ${id}::uuid AND tenant_id = ${ctx.tenantId}::uuid FOR UPDATE`;
    if (locked.length === 0) throw AppException.notFound('POS terminal');
    const terminal = await tx.posTerminal.findUniqueOrThrow({
      where: { id },
      include: terminalInclude,
    });
    await this.access.warehouse(ctx, terminal.warehouseId, tx);
    return terminal;
  }
}
