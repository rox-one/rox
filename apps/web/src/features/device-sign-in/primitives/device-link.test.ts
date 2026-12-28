import { createRoot } from 'solid-js';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type {
  SignedInDeviceSource,
  WaitingDevice,
} from '../context/device-sign-in-source';
import { createDeviceLink, requestInHand } from './device-link';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const LIFETIME_MS = 300_000;
const PHONE = { matchCode: '4821', userAgent: 'iPhone' };

function setup(overrides: Partial<SignedInDeviceSource> = {}) {
  let made = 0;
  let waiting: WaitingDevice[] | undefined = [];
  const answers: string[] = [];
  const source: SignedInDeviceSource = {
    createLink: async () => {
      made += 1;
      return {
        t: 'created',
        link: {
          requestId: `r${made}`,
          code: `code${made}`,
          expiresAt: Date.now() + LIFETIME_MS,
        },
      };
    },
    waitingDevices: async () => waiting,
    answer: async (id, decision) => {
      answers.push(`${decision}:${id}`);
      return 'done';
    },
    ...overrides,
  };
  const { link, dispose } = createRoot((dispose) => ({
    link: createDeviceLink(source),
    dispose,
  }));
  return {
    link,
    dispose,
    answers,
    waitFor: (devices: WaitingDevice[] | undefined) => {
      waiting = devices;
    },
  };
}
const look = () => vi.advanceTimersByTimeAsync(2000);

it('asks about the device that scanned the code and lets it in', async () => {
  const { link, answers, waitFor, dispose } = setup();
  await vi.advanceTimersByTimeAsync(0);
  expect(link.state()).toEqual({ t: 'code', code: 'code1' });
  expect(requestInHand()).toBe('r1');

  waitFor([
    { id: 'other', ...PHONE },
    { id: 'r1', ...PHONE },
  ]);
  await look();
  expect(link.state()).toMatchObject({ t: 'asking', device: { id: 'r1' } });

  link.approve();
  await vi.advanceTimersByTimeAsync(0);
  expect(answers).toEqual(['approve:r1']);
  expect(link.state()).toEqual({ t: 'connected' });
  expect(requestInHand()).toBeUndefined();
  dispose();
});

it('keeps the code while the service is out of reach', async () => {
  const { link, waitFor, dispose } = setup();
  waitFor(undefined);
  await look();
  await look();
  expect(link.state()).toEqual({ t: 'code', code: 'code1' });
  dispose();
});

it('draws a new code when nobody scanned the last, but not for ever', async () => {
  const { link, dispose } = setup();
  await vi.advanceTimersByTimeAsync(LIFETIME_MS + 4000);
  expect(link.state()).toEqual({ t: 'code', code: 'code2' });
  await vi.advanceTimersByTimeAsync(10 * LIFETIME_MS);
  expect(link.state()).toEqual({ t: 'expired' });
  link.renew();
  await vi.advanceTimersByTimeAsync(0);
  expect(link.state()).toMatchObject({ t: 'code' });
  dispose();
});

it('says when the device stopped waiting, and lets a failed answer repeat', async () => {
  const { link, waitFor, dispose } = setup({ answer: async () => 'failed' });
  await vi.advanceTimersByTimeAsync(0);
  waitFor([{ id: 'r1', ...PHONE }]);
  await look();
  link.approve();
  await vi.advanceTimersByTimeAsync(0);
  expect(link.state()).toMatchObject({ t: 'asking', failed: true });
  waitFor([]);
  await look();
  expect(link.state()).toEqual({ t: 'expired' });
  dispose();
});

it('stops looking once it is gone from the screen', async () => {
  const waitingDevices = vi.fn(async () => []);
  const { dispose } = setup({ waitingDevices });
  await look();
  const looked = waitingDevices.mock.calls.length;
  expect(looked).toBeGreaterThan(0);
  dispose();
  await vi.advanceTimersByTimeAsync(20_000);
  expect(waitingDevices).toHaveBeenCalledTimes(looked);
  expect(requestInHand()).toBeUndefined();
});
