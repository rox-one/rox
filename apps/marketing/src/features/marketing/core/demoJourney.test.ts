import { afterEach, expect, it, vi } from 'vitest';
import { analytics } from '../../../app/utils/utilAnalytic';
import { journeyPath, recordDemo, selectDemo } from './demoJourney';

vi.mock('../../../app/utils/utilAnalytic', () => ({
  analytics: { trackPosthog: vi.fn() },
}));

afterEach(() => {
  sessionStorage.clear();
  selectDemo(undefined);
  delete document.documentElement.dataset.roxHeadline;
  vi.clearAllMocks();
});

it('deduplicates the case and source pair and never forwards text or URL data', () => {
  document.documentElement.dataset.roxHeadline = 'proof';
  for (let i = 0; i < 2; i++) {
    recordDemo('case_selected', 'support');
    recordDemo('source_opened', 'support');
    recordDemo('draft_approved', 'support');
    recordDemo('continue', 'support');
  }
  expect(vi.mocked(analytics.trackPosthog).mock.calls).toEqual(
    ['case_selected', 'source_opened', 'draft_approved', 'continue'].map(
      (event) => ['rox_demo_' + event, { demo: 'support', arm: 'proof' }]
    )
  );
  expect(journeyPath('/app/signup', 'support')).toBe(
    '/app/signup?roxDemo=support&roxHeadline=proof'
  );
  document.documentElement.dataset.roxHeadline = 'unknown';
  expect(journeyPath('/app/signup')).toBe('/app/signup');
});
