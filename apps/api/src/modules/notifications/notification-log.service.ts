import { Injectable } from '@nestjs/common';
import { type NotificationChannel } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class NotificationLogService {
  constructor(private readonly prisma: PrismaService) {}

  /** True when this event was already delivered (jobs may run more than once). */
  async alreadySent(eventId: string, recipient?: string): Promise<boolean> {
    const count = await this.prisma.notificationLog.count({
      where: { eventId, status: 'SENT', recipient },
    });
    return count > 0;
  }

  async record(entry: {
    eventId: string;
    tenantId: string | null;
    channel: NotificationChannel;
    template: string;
    recipient: string;
    status: 'SENT' | 'FAILED';
    error?: string;
  }): Promise<void> {
    await this.prisma.notificationLog.create({
      data: { ...entry, error: entry.error?.slice(0, 1000) },
    });
  }
}
