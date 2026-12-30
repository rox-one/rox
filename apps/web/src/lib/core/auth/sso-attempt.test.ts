import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  beginSsoAttempt,
  forgetSsoAttempts,
  isOwnSsoAttempt,
} from './sso-attempt';

const memoryStore = () => {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: (key: string) => {
      values.delete(key);
    },
  };
};

describe('sso attempts', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('knows the attempts started here, whichever tab finishes first', () => {
    const store = memoryStore();
    const first = beginSsoAttempt(store);
    const second = beginSsoAttempt(store);
    expect(isOwnSsoAttempt(second, store)).toBe(true);
    expect(isOwnSsoAttempt(first, store)).toBe(true);
  });

  it('does not know an attempt started elsewhere, or none at all', () => {
    const store = memoryStore();
    const foreign = beginSsoAttempt(memoryStore());
    expect(isOwnSsoAttempt(foreign, store)).toBe(false);
    beginSsoAttempt(store);
    expect(isOwnSsoAttempt(foreign, store)).toBe(false);
    expect(isOwnSsoAttempt(undefined, store)).toBe(false);
    expect(isOwnSsoAttempt('', store)).toBe(false);
  });

  it('forgets an attempt after an hour', () => {
    const store = memoryStore();
    const id = beginSsoAttempt(store);
    vi.advanceTimersByTime(59 * 60 * 1000);
    expect(isOwnSsoAttempt(id, store)).toBe(true);
    vi.advanceTimersByTime(60 * 1000);
    expect(isOwnSsoAttempt(id, store)).toBe(false);
  });

  it('forgets every attempt once signed in', () => {
    const store = memoryStore();
    const id = beginSsoAttempt(store);
    forgetSsoAttempts(store);
    expect(isOwnSsoAttempt(id, store)).toBe(false);
  });

  it('starts over when the stored value is not readable', () => {
    for (const broken of ['{', '{}', '[1]']) {
      const store = memoryStore();
      store.setItem('rox-sso-attempts', broken);
      expect(isOwnSsoAttempt('x', store)).toBe(false);
      expect(isOwnSsoAttempt(beginSsoAttempt(store), store)).toBe(true);
    }
  });
});
