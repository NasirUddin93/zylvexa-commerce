import { Module } from '@nestjs/common';
import { DiscoveryModule } from '@nestjs/core';
import { LoggerModule } from 'nestjs-pino';
import { AppConfigService } from './config/app-config.service';
import { AppConfigModule } from './config/config.module';
import { PrismaModule } from './database/prisma.module';
import { CacheModule } from './infrastructure/cache/cache.module';
import { loggerOptions } from './infrastructure/logging';
import { MailService } from './infrastructure/mail/mail.service';
import { MetricsModule } from './infrastructure/metrics/metrics.module';
import { WorkerMetricsService } from './infrastructure/metrics/worker-metrics.service';
import { OutboxRelayService } from './infrastructure/outbox/outbox-relay.service';
import { OutboxModule } from './infrastructure/outbox/outbox.module';
import { DeadLetterService } from './infrastructure/queue/dead-letter.service';
import { QueueModule } from './infrastructure/queue/queue.module';
import { RedisModule } from './infrastructure/redis/redis.module';
import { AuditLogsModule } from './modules/audit-logs/audit-logs.module';
import { UserTokensService } from './modules/auth/user-tokens.service';
import { CustomerPasswordResetsService } from './modules/customers/customer-password-resets.service';
import { InventoryModule } from './modules/inventory/inventory.module';
import { EmailProcessor } from './modules/notifications/email.processor';
import { InventoryAlertProcessor } from './modules/notifications/inventory-alert.processor';
import { MaintenanceProcessor } from './modules/notifications/maintenance.processor';
import { NotificationLogService } from './modules/notifications/notification-log.service';
import { PaymentsModule } from './modules/payments/payments.module';
import { PaymentsProcessor } from './modules/payments/payments.processor';
import { ShipmentsModule } from './modules/shipments/shipments.module';
import { ShipmentsProcessor } from './modules/shipments/shipments.processor';
import { EntitlementsModule } from './modules/subscriptions/entitlements.module';
import { SubscriptionsProcessor } from './modules/subscriptions/subscriptions.processor';
import { SubscriptionsModule } from './modules/subscriptions/subscriptions.module';
import { TenantsModule } from './modules/tenants/tenants.module';

/**
 * Background worker composition root: same codebase as the API, separate process.
 * Runs the outbox relay and BullMQ processors; serves only its metrics over HTTP.
 */
@Module({
  imports: [
    DiscoveryModule,
    AppConfigModule,
    LoggerModule.forRootAsync({ inject: [AppConfigService], useFactory: loggerOptions }),
    PrismaModule,
    RedisModule,
    CacheModule,
    OutboxModule,
    MetricsModule,
    AuditLogsModule,
    EntitlementsModule,
    QueueModule,
    TenantsModule,
    InventoryModule,
    PaymentsModule,
    ShipmentsModule,
    SubscriptionsModule,
  ],
  providers: [
    MailService,
    UserTokensService,
    CustomerPasswordResetsService,
    NotificationLogService,
    DeadLetterService,
    OutboxRelayService,
    WorkerMetricsService,
    EmailProcessor,
    InventoryAlertProcessor,
    MaintenanceProcessor,
    PaymentsProcessor,
    ShipmentsProcessor,
    SubscriptionsProcessor,
  ],
})
export class WorkerModule {}
