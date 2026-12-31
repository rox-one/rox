/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from 'vitest';
import {
  dismissDemo,
  enterDemo,
  readJourney,
  rememberDemoJourney,
  sampleTaskKey,
  taskConfirmed,
  watchFirstTask,
} from './demoJourney';

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  sessionStorage.clear();
});

it.each(['/app/login', '/app/signup', '/app/onboarding'])(
  'resumes the selected template via %s without personal data',
  (pathname) => {
    const track = vi.fn();
    const stop = watchFirstTask(track);
    try {
      const link = {
        pathname,
        search:
          '?roxDemo=contract&email=private&roxHeadline=proof&message=private',
      };
      rememberDemoJourney(link);
      rememberDemoJourney(link);
      expect(JSON.stringify(sessionStorage)).not.toContain('private');
      taskConfirmed();
      expect(track).not.toHaveBeenCalled();
      expect(enterDemo(track)).toBe('contract');
      expect(enterDemo(track)).toBe('contract');
      dismissDemo();
      rememberDemoJourney(link);
      expect(enterDemo(track)).toBeUndefined();
      taskConfirmed(sampleTaskKey('contract'));
      expect(track).toHaveBeenCalledTimes(1);
      taskConfirmed('THREAD:private');
      taskConfirmed();
      expect(track.mock.calls).toEqual([
        ['rox_demo_signed_in', { demo: 'contract', arm: 'proof' }],
        ['rox_demo_first_task', { demo: 'contract', arm: 'proof' }],
      ]);
    } finally {
      stop();
    }
  }
);

it('rejects arbitrary routes and unknown identifiers, expires after a day', () => {
  vi.useFakeTimers();
  rememberDemoJourney({ pathname: '/app/mail', search: '?roxDemo=meeting' });
  rememberDemoJourney({
    pathname: '/app/signup',
    search: '?roxDemo=__proto__&roxHeadline=custom',
  });
  expect(readJourney()).toBeUndefined();
  rememberDemoJourney({ pathname: '/app/signup', search: '?roxDemo=meeting' });
  expect(readJourney()?.demo).toBe('meeting');
  vi.advanceTimersByTime(86400000);
  expect(readJourney()).toBeUndefined();
});

it('never blocks signup if session storage is unavailable', () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  rememberDemoJourney({ pathname: '/app/signup', search: '?roxDemo=support' });
  expect(readJourney()).toBeUndefined();
});
