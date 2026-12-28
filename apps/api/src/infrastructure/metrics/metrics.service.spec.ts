import { MetricsService } from './metrics.service';

describe('MetricsService', () => {
  it('counts a provider that fails or answers 5xx as unavailable', async () => {
    const metrics = new MetricsService();
    const ask = (status: number) => metrics.providerRequest('p', () => Promise.resolve({ status }));
    await expect(ask(200)).resolves.toEqual({ status: 200 });
    // It answered: the request was wrong, not the provider.
    await ask(401);
    await ask(503);
    const error = new Error('no answer');
    await expect(metrics.providerRequest('p', () => Promise.reject(error))).rejects.toBe(error);
    const text = await metrics.registry.metrics();
    const count = 'provider_request_duration_seconds_count';
    expect(text).toContain(`${count}{provider="p",outcome="ok"} 2`);
    expect(text).toContain(`${count}{provider="p",outcome="unavailable"} 2`);
  });
});
