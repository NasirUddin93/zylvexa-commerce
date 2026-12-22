import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { AppConfigService } from './config/app-config.service';
import { AppConfigModule } from './config/config.module';
import { PrismaModule } from './database/prisma.module';
import { CacheModule } from './infrastructure/cache/cache.module';
import { loggerOptions } from './infrastructure/logging';
import { MailService } from './infrastructure/mail/mail.service';
import { OutboxRelayService } from './infrastructure/outbox/outbox-relay.service';
import { OutboxModule } from './infrastructure/outbox/outbox.module';
import { DeadLetterService } from './infrastructure/queue/dead-letter.service';
import { QueueModule } from './infrastructure/queue/queue.module';
import { RedisModule } from './infrastructure/redis/redis.module';
import { AuditLogsModule } from './modules/audit-logs/audit-logs.module';
import { UserTokensService } from './modules/auth/user-tokens.service';
import { InventoryModule } from './modules/inventory/inventory.module';
import { EmailProcessor } from './modules/notifications/email.processor';
import { InventoryAlertProcessor } from './modules/notifications/inventory-alert.processor';
import { MaintenanceProcessor } from './modules/notifications/maintenance.processor';
import { NotificationLogService } from './modules/notifications/notification-log.service';
import { TenantsModule } from './modules/tenants/tenants.module';

/**
 * Background worker composition root: same codebase as the API, separate process.
 * Runs the outbox relay and BullMQ processors; serves no HTTP traffic.
 */
@Module({
  imports: [
    AppConfigModule,
    LoggerModule.forRootAsync({ inject: [AppConfigService], useFactory: loggerOptions }),
    PrismaModule,
    RedisModule,
    CacheModule,
    OutboxModule,
    AuditLogsModule,
    QueueModule,
    TenantsModule,
    InventoryModule,
  ],
  providers: [
    MailService,
    UserTokensService,
    NotificationLogService,
    DeadLetterService,
    OutboxRelayService,
    EmailProcessor,
    InventoryAlertProcessor,
    MaintenanceProcessor,
  ],
})
export class WorkerModule {}
