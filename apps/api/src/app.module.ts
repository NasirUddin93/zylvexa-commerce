import { type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';
import type Redis from 'ioredis';
import { LoggerModule } from 'nestjs-pino';
import { RequestContextMiddleware } from './common/context/request-context.middleware';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { TenantAccessGuard } from './common/guards/tenant-access.guard';
import { ResponseEnvelopeInterceptor } from './common/interceptors/response-envelope.interceptor';
import { AppConfigService } from './config/app-config.service';
import { AppConfigModule } from './config/config.module';
import { PrismaModule } from './database/prisma.module';
import { CacheModule } from './infrastructure/cache/cache.module';
import { loggerOptions } from './infrastructure/logging';
import { MetricsMiddleware } from './infrastructure/metrics/metrics.middleware';
import { MetricsModule } from './infrastructure/metrics/metrics.module';
import { OutboxModule } from './infrastructure/outbox/outbox.module';
import { REDIS, RedisModule } from './infrastructure/redis/redis.module';
import { AuditLogsModule } from './modules/audit-logs/audit-logs.module';
import { AuthModule } from './modules/auth/auth.module';
import { BranchesModule } from './modules/branches/branches.module';
import { CartModule } from './modules/cart/cart.module';
import { CatalogModule } from './modules/catalog/catalog.module';
import { CustomersModule } from './modules/customers/customers.module';
import { HealthModule } from './modules/health/health.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { OrdersModule } from './modules/orders/orders.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { PosModule } from './modules/pos/pos.module';
import { PurchasesModule } from './modules/purchases/purchases.module';
import { ReportsModule } from './modules/reports/reports.module';
import { ReturnsModule } from './modules/returns/returns.module';
import { RolesModule } from './modules/roles/roles.module';
import { ShipmentsModule } from './modules/shipments/shipments.module';
import { StorefrontModule } from './modules/storefront/storefront.module';
import { SuppliersModule } from './modules/suppliers/suppliers.module';
import { EntitlementsModule } from './modules/subscriptions/entitlements.module';
import { SubscriptionsModule } from './modules/subscriptions/subscriptions.module';
import { TenantsModule } from './modules/tenants/tenants.module';
import { UsersModule } from './modules/users/users.module';
import { WarehousesModule } from './modules/warehouses/warehouses.module';

/** HTTP API composition root (modular monolith). The worker uses WorkerModule instead. */
@Module({
  imports: [
    AppConfigModule,
    LoggerModule.forRootAsync({ inject: [AppConfigService], useFactory: loggerOptions }),
    PrismaModule,
    RedisModule,
    ThrottlerModule.forRootAsync({
      inject: [AppConfigService, REDIS],
      useFactory: (config: AppConfigService, redis: Redis) => ({
        throttlers: [
          {
            name: 'default',
            ttl: config.get('THROTTLE_TTL_SECONDS') * 1000,
            limit: config.get('THROTTLE_LIMIT'),
          },
        ],
        // Redis-backed counters so limits hold across API replicas.
        storage: new ThrottlerStorageRedisService(redis),
      }),
    }),
    CacheModule,
    OutboxModule,
    MetricsModule,
    AuditLogsModule,
    EntitlementsModule,
    HealthModule,
    AuthModule,
    UsersModule,
    TenantsModule,
    RolesModule,
    BranchesModule,
    WarehousesModule,
    CatalogModule,
    InventoryModule,
    SuppliersModule,
    PurchasesModule,
    PosModule,
    StorefrontModule,
    CustomersModule,
    CartModule,
    OrdersModule,
    PaymentsModule,
    ShipmentsModule,
    ReturnsModule,
    ReportsModule,
    SubscriptionsModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_INTERCEPTOR, useClass: ResponseEnvelopeInterceptor },
    // Order matters: rate limit → authenticate → tenant membership + permissions.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: TenantAccessGuard },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestContextMiddleware, MetricsMiddleware).forRoutes('*path');
  }
}
