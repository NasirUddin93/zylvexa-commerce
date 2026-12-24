import { Test } from '@nestjs/testing';
import { PaymentsProcessor } from '../src/modules/payments/payments.processor';
import { ShipmentsProcessor } from '../src/modules/shipments/shipments.processor';
import { SubscriptionsProcessor } from '../src/modules/subscriptions/subscriptions.processor';
import { WorkerModule } from '../src/worker.module';

/** The worker has its own list of modules, so a module that works in the API can break it. */
describe('Worker (e2e)', () => {
  it('starts with everything its jobs need', async () => {
    const worker = await Test.createTestingModule({ imports: [WorkerModule] }).compile();
    worker.useLogger(false);
    await worker.init();
    await expect(worker.get(PaymentsProcessor).process()).resolves.toEqual({
      // Other tests may have left something to do.
      cancelled: expect.any(Number),
      payments: expect.any(Number),
      refunds: expect.any(Number),
    });
    await expect(worker.get(SubscriptionsProcessor).process()).resolves.toEqual(
      expect.objectContaining({ renewals: expect.any(Number), ended: expect.any(Number) }),
    );
    await expect(worker.get(ShipmentsProcessor).process()).resolves.toEqual(expect.any(Number));
    await worker.close();
  });
});
