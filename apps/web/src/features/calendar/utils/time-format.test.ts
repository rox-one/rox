import { setInterfaceLanguage } from '@app/lib/i18n';
import { afterEach, expect, it } from 'vitest';
import { getDefaultCalendarTimeFormat } from './time-format';

afterEach(() => setInterfaceLanguage('en'));

it('writes 24 hours where the interface language does', () => {
  setInterfaceLanguage('ru');
  expect(getDefaultCalendarTimeFormat()).toBe('24-hour');
});
