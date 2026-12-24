/** BullMQ queue names (see plan §10). Only queues with processors in this phase are registered. */
export const QUEUES = {
  EMAIL: 'email-queue',
  NOTIFICATION: 'notification-queue',
  INVENTORY_ALERT: 'inventory-alert-queue',
  MAINTENANCE: 'maintenance-queue',
  PAYMENTS: 'payments-queue',
  SHIPPING: 'shipping-queue',
  SUBSCRIPTIONS: 'subscriptions-queue',
  DEAD_LETTER: 'dead-letter-queue',
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

/** Retries with exponential backoff and bounded retention for every job. */
export const DEFAULT_JOB_OPTIONS = {
  attempts: 5,
  backoff: { type: 'exponential', delay: 5_000 },
  removeOnComplete: { age: 24 * 3600, count: 1_000 },
  removeOnFail: { age: 7 * 24 * 3600 },
} as const;
