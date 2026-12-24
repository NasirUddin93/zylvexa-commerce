import { QUEUES, type QueueName } from '../queue/queue.constants';

/** Every outbox event type and the queue that handles it. */
export const OUTBOX_ROUTES = {
  'user.registered': QUEUES.EMAIL,
  'user.verification_requested': QUEUES.EMAIL,
  'user.password_reset_requested': QUEUES.EMAIL,
  'customer.password_reset_requested': QUEUES.EMAIL,
  'invitation.created': QUEUES.EMAIL,
  'inventory.low_stock': QUEUES.INVENTORY_ALERT,
  'order.placed': QUEUES.EMAIL,
  'order.status_changed': QUEUES.EMAIL,
  'order.refunded': QUEUES.EMAIL,
  'order.return_decided': QUEUES.EMAIL,
  'subscription.notice': QUEUES.EMAIL,
  'subscription.paid': QUEUES.EMAIL,
} as const satisfies Record<string, QueueName>;

export type OutboxEventType = keyof typeof OUTBOX_ROUTES;

/** Shape of every job created from an outbox event. */
export interface OutboxJobData<P = Record<string, unknown>> {
  eventId: string;
  type: OutboxEventType;
  tenantId: string | null;
  payload: P;
}
