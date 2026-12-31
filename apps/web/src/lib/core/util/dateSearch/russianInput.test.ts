import { setInterfaceLanguage } from '@app/lib/i18n';
import { createRoot } from 'solid-js';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { storedMentionLabel } from '../dateParser';
import { formatDateWithContext, formatRelativeDay } from './dateLabels';
import { parseTime } from './parseTime';
import { readRussianInput } from './russianInput';
import { useDateSearch } from './useDateSearch';

describe('readRussianInput', () => {
  it.each([
    ['завтра', 'tomorrow'],
    ['17 фев', '17 february'],
    ['завт', 'tomorrow'],
    ['завтра в 15:00', 'tomorrow 15:00'],
    ['завтра в 9', 'tomorrow 9:00'],
    ['9 утра завтра', '9am tomorrow'],
    ['в пятницу в 3 дня', 'friday 3pm'],
    ['3 дня', '3 day'],
    ['через неделю', 'in 1 week'],
    ['через полчаса', 'in 30 minutes'],
    ['через два дня', 'in 2 day'],
    ['30мин', '30 minute'],
    ['1ч30м', '1 hour 30 minute'],
    ['15 января 2027 г.', '15 january 2027'],
    ['15-го января в 10:30', '15 january 10:30'],
    ['к концу недели', 'end of week'],
    ['каждую среду в 7 вечера', 'every wednesday 7pm'],
    ['по будням в 9', 'weekdays 9:00'],
    ['вт с 14 до 16', 'tuesday 14:00-16:00'],
    ['вт 14:00 1ч 30м', 'tuesday 14:00 1 hour 30 minute'],
  ])('reads %s', (typed, english) => {
    expect(readRussianInput(typed)).toBe(english);
  });

  it.each([
    ['в 14 ч 30 мин', '14:30'],
    ['завтра в 15.30', 'tomorrow 15:30'],
    ['в пятницу 25 декабря', '25 december'],
    ['месяц', '1 month'],
  ])('does not mistake %s for another date', (typed, english) => {
    expect(readRussianInput(typed)).toBe(english);
  });

  it.each([
    'в прошлую пятницу',
    'в следующую пятницу',
    'неделю назад',
    'эта неделя',
    'через неделю в пятницу',
    'конец месяца',
    'среда разработки',
    'план по',
    'по',
    'за',
  ])('reads nothing in %s', (typed) => {
    expect(readRussianInput(typed)).toBe(typed);
  });

  it('leaves other input alone', () => {
    expect(readRussianInput('Tomorrow 9AM')).toBe('Tomorrow 9AM');
    expect(readRussianInput('сергей')).toBe('сергей');
  });

  it('does not complete a word that two could follow', () => {
    // март, май
    expect(readRussianInput('ма')).toBe('ма');
  });
});

describe('dates in the Russian interface', () => {
  beforeAll(() => setInterfaceLanguage('ru'));
  afterAll(() => setInterfaceLanguage('en'));
  beforeEach(() => {
    vi.useFakeTimers();
    // Thursday afternoon, local time.
    vi.setSystemTime(new Date(2026, 8, 24, 16, 3));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const search = (query: string) =>
    createRoot((dispose) => {
      const options = useDateSearch({ query: () => query })();
      dispose();
      return options;
    });

  it.each([
    ['завтра в 15:00', new Date(2026, 8, 25, 15)],
    ['tomorrow 3pm', new Date(2026, 8, 25, 15)],
    ['через 3 дня в 9 утра', new Date(2026, 8, 27, 9)],
    ['15 октября в 10', new Date(2026, 9, 15, 10)],
    ['15.10 в 10:00', new Date(2026, 9, 15, 10)],
    ['10:00 пятница', new Date(2026, 8, 25, 10)],
  ])('finds %s first', (query, date) => {
    const [first] = search(query);
    expect(first?.date).toEqual(date);
    expect(first?.timed).toBe(true);
  });

  it('finds a preset by the start of its Russian name', () => {
    expect(search('сег')[0]?.id).toBe('preset-today');
    expect(search('в')[0]?.id).toMatch(/^preset-/);
  });

  it('reads a time typed in Russian', () => {
    expect(parseTime('завтра в 7 вечера')).toEqual({
      time: { hours: 19, minutes: 0 },
      rest: 'tomorrow',
    });
  });

  it('shows a date in Russian and saves its label in English', () => {
    const tomorrow = new Date(2026, 8, 25, 15);

    expect(formatRelativeDay(tomorrow)).toBe('Завтра');
    expect(formatDateWithContext(tomorrow)).toBe('Завтра, 15:00');
    expect(storedMentionLabel(tomorrow)).toBe('Tomorrow');
    expect(storedMentionLabel(tomorrow, true)).toBe('Tomorrow, 3:00 PM');
  });
});
