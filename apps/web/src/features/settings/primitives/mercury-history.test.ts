import { DEFAULT_MERCURY_SETTINGS } from '@theme/mercury/settings';
import {
  mercurySettings,
  setMercurySettings,
} from '@theme/signals/mercurySignals';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMercuryHistory } from './mercury-history';

beforeEach(() => {
  vi.useFakeTimers();
  setMercurySettings(DEFAULT_MERCURY_SETTINGS);
});
afterEach(() => vi.useRealTimers());

describe('createMercuryHistory', () => {
  it('takes back one change at a time', () => {
    const history = createMercuryHistory();
    history.change({ character: 'prism' });
    history.change({ radius: 14 });
    history.undo();
    expect(mercurySettings()).toEqual({
      ...DEFAULT_MERCURY_SETTINGS,
      character: 'prism',
    });
    history.undo();
    expect(mercurySettings()).toEqual(DEFAULT_MERCURY_SETTINGS);
    expect(history.canUndo()).toBe(false);
  });

  it('takes back a whole drag of a slider at once', () => {
    const history = createMercuryHistory();
    for (const strength of [35, 40, 45]) {
      history.change({ strength });
      vi.advanceTimersByTime(100);
    }
    vi.advanceTimersByTime(2000);
    history.change({ strength: 60 });
    history.undo();
    expect(mercurySettings().strength).toBe(45);
    history.undo();
    expect(mercurySettings().strength).toBe(30);
  });

  it('keeps no step for a change that changes nothing', () => {
    const history = createMercuryHistory();
    history.change({ radius: DEFAULT_MERCURY_SETTINGS.radius });
    expect(history.canUndo()).toBe(false);
  });
});
