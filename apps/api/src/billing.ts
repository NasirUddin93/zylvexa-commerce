/* eslint-disable no-console -- a command that prints its answer */
import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { LoggerModule } from 'nestjs-pino';
import { AppConfigService } from './config/app-config.service';
import { AppConfigModule } from './config/config.module';
import { PrismaModule } from './database/prisma.module';
import { PrismaService } from './database/prisma.service';
import { loggerOptions } from './infrastructure/logging';
import { MetricsModule } from './infrastructure/metrics/metrics.module';
import { OutboxModule } from './infrastructure/outbox/outbox.module';
import { AuditLogsModule } from './modules/audit-logs/audit-logs.module';
import { EntitlementsModule } from './modules/subscriptions/entitlements.module';
import { SubscriptionPaymentsService } from './modules/subscriptions/subscription-payments.service';
import { invoiceNumber } from './modules/subscriptions/subscription.mapper';
import { SubscriptionsModule } from './modules/subscriptions/subscriptions.module';

const USAGE = `Subscription invoices, for the people who run the platform.

  node dist/billing.js open                            invoices that are not paid
  node dist/billing.js review                          payments that need a person
  node dist/billing.js pay SUB-000123 "bank ref 9876"  record money that came another way`;

@Module({
  imports: [
    AppConfigModule,
    LoggerModule.forRootAsync({ inject: [AppConfigService], useFactory: loggerOptions }),
    PrismaModule,
    MetricsModule,
    OutboxModule,
    AuditLogsModule,
    EntitlementsModule,
    SubscriptionsModule,
  ],
})
class BillingModule {}

/** There is no web page for the platform's own staff, so this runs on the server. */
async function main([command, number, reference]: string[]) {
  const id = /^(?:SUB-)?0*(\d{1,9})$/i.exec(number ?? '')?.[1];
  if (!['open', 'review', 'pay'].includes(command) || (command === 'pay' && !(id && reference))) {
    console.log(USAGE);
    process.exitCode = 1;
    return;
  }
  const app = await NestFactory.createApplicationContext(BillingModule, { logger: ['error'] });
  try {
    const prisma = app.get(PrismaService, { strict: false });
    const business = { subscription: { select: { tenant: { select: { name: true } } } } };
    if (command === 'pay') {
      const payments = app.get(SubscriptionPaymentsService, { strict: false });
      const paid = await payments.recordManual(Number(id), reference);
      console.log(`${invoiceNumber(paid.number)} is paid until ${paid.periodEnd!.toISOString()}`);
    } else if (command === 'open') {
      const rows = await prisma.subscriptionInvoice.findMany({
        where: { status: 'OPEN' },
        include: business,
        orderBy: { dueAt: 'asc' },
      });
      console.table(
        rows.map((i) => ({
          invoice: invoiceNumber(i.number),
          business: i.subscription.tenant.name,
          plan: `${i.planName} (${i.interval})`,
          total: `${i.total.toFixed(2)} ${i.currency}`,
          due: i.dueAt.toISOString().slice(0, 10),
        })),
      );
    } else {
      const rows = await prisma.subscriptionPayment.findMany({
        where: { status: 'REVIEW' },
        include: { invoice: { include: business } },
        orderBy: { createdAt: 'asc' },
      });
      console.table(
        rows.map((p) => ({
          invoice: invoiceNumber(p.invoice.number),
          business: p.invoice.subscription.tenant.name,
          reference: p.reference,
          transaction: p.providerTransactionId,
          note: p.note,
        })),
      );
    }
  } finally {
    await app.close();
  }
}

main(process.argv.slice(2)).catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
