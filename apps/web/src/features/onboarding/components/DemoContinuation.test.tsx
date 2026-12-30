/** @vitest-environment jsdom */
import {
  rememberDemoJourney,
  taskConfirmed,
} from '@app/lib/analytics/demoJourney';
import { createSignal } from 'solid-js';
import { render } from 'solid-js/web';
import { afterEach, expect, it, vi } from 'vitest';
import { DemoContinuation } from './DemoContinuation';

const mocks = vi.hoisted(() => ({
  track: vi.fn(),
  open: vi.fn(() => ({})),
  ready: () => false as boolean,
}));
vi.mock('@app/lib/analytics/analytics-context', () => ({
  useAnalytics: () => ({ track: mocks.track }),
}));
vi.mock('@queries/auth/user-info', () => ({
  useUserInfoQuery: () => ({
    isSuccess: true,
    get data() {
      return {
        authenticated: true,
        isAgent: false,
        tutorialComplete: mocks.ready(),
      };
    },
  }),
}));
vi.mock('@components/app/split-layout/layout', () => ({
  useSplitLayout: () => ({ popoverSplit: mocks.open }),
}));
vi.mock('@app/lib/i18n', () => ({ t: (key: string) => key }));
afterEach(() => {
  sessionStorage.clear();
  vi.clearAllMocks();
});
it.each(['support', 'contract', 'meeting'])(
  'waits for onboarding and opens a separate editable %s draft only on request',
  (demo) => {
    const [ready, setReady] = createSignal(false);
    mocks.ready = ready;
    rememberDemoJourney({
      pathname: '/app/signup',
      search: '?roxDemo=' + demo,
    });
    const target = document.body.appendChild(document.createElement('div'));
    const dispose = render(() => <DemoContinuation />, target);
    try {
      expect(target.textContent).toBe('');
      setReady(true);
      expect(target.querySelectorAll('button')).toHaveLength(2);
      expect(mocks.open).not.toHaveBeenCalled();
      target.querySelector('button')?.click();
      expect(mocks.open).toHaveBeenCalledWith({
        type: 'component',
        id: 'task-compose',
        params: {
          initialTitle: expect.stringMatching(/Title$/),
          initialContent: expect.stringMatching(/Body$/),
          composerContext: { key: 'rox-demo-' + demo },
        },
      });
      expect(target.textContent).toBe('');
      taskConfirmed('rox-demo-' + demo);
      expect(mocks.track).toHaveBeenCalledTimes(1);
      taskConfirmed();
      expect(mocks.track).toHaveBeenCalledTimes(2);
    } finally {
      dispose();
      target.remove();
    }
  }
);

it('lets returning users skip the sample', () => {
  mocks.ready = () => true;
  rememberDemoJourney({
    pathname: '/app/onboarding',
    search: '?roxDemo=meeting',
  });
  const target = document.body.appendChild(document.createElement('div'));
  const dispose = render(() => <DemoContinuation />, target);
  try {
    target.querySelectorAll('button')[1].click();
    expect(target.textContent).toBe('');
    expect(mocks.open).not.toHaveBeenCalled();
  } finally {
    dispose();
    target.remove();
  }
});
