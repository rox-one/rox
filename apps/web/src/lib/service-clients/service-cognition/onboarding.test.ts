import { afterEach, describe, expect, it, vi } from 'vitest';
import { onboardingClient } from './onboarding';

function answer(status: number, body: unknown) {
  vi.stubGlobal('fetch', async () => Response.json(body, { status }));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('finishing onboarding', () => {
  it('goes on in a local installation without the agent service', async () => {
    answer(503, { error: 'service-off', service: 'agent' });
    const result = await onboardingClient.complete({ skipped: false });
    expect(result.isOk()).toBe(true);
  });

  it('fails when the service is there and does not answer', async () => {
    answer(503, { message: 'overloaded' });
    const result = await onboardingClient.complete({ skipped: false });
    expect(result._unsafeUnwrapErr()[0].code).toBe('HTTP_ERROR');
  });

  it('returns the finished row otherwise', async () => {
    const row = { status: 'completed', skipped: true, started_at: '' };
    answer(200, row);
    const result = await onboardingClient.complete({ skipped: true });
    expect(result._unsafeUnwrap()).toEqual(row);
  });
});
