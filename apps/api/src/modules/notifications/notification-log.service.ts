import { Injectable } from '@nestjs/common';
import { type NotificationChannel } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';

const HOUR_MS = 3600 * 1000;
const MAX_LINKS_PER_HOUR = 5;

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

  /** True when an address got so many of these emails that somebody may be flooding it. */
  async isFlooded(template: string, recipient: string): Promise<boolean> {
    const count = await this.prisma.notificationLog.count({
      where: { template, recipient, createdAt: { gt: new Date(Date.now() - HOUR_MS) } },
    });
    return count >= MAX_LINKS_PER_HOUR;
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
