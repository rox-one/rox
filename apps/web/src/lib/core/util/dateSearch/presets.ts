import { inEnglish, t } from '@app/lib/i18n';
import { addDays, addWeeks, endOfDay, endOfWeek, nextDay } from 'date-fns';

interface DatePreset {
  id: string;
  readonly label: string;
  shortLabel?: string;
  keywords: string[];
  getDate: (baseDate?: Date) => Date;
  category?: 'quick' | 'week' | 'month' | 'year' | 'weekday';
}

function getNextWeekday(weekday: 0 | 1 | 2 | 3 | 4 | 5 | 6, baseDate: Date) {
  const today = baseDate.getDay();
  if (today === weekday) {
    return addDays(endOfDay(baseDate), 7);
  }
  return endOfDay(nextDay(baseDate, weekday));
}

const DATE_PRESETS: DatePreset[] = [
  {
    id: 'today',
    get label() {
      return t('dateWords.today');
    },
    shortLabel: 'Today',
    keywords: ['today', 'tod', 'end', 'end of day', 'eod'],
    getDate: (baseDate = new Date()) => endOfDay(baseDate),
    category: 'quick',
  },
  {
    id: 'tomorrow',
    get label() {
      return t('dateWords.tomorrow');
    },
    shortLabel: 'Tom',
    keywords: ['tomorrow', 'tmrw', 'tmr', 'tom', 'tomorow', 'tomoro', 'tmro'],
    getDate: (baseDate = new Date()) => addDays(endOfDay(baseDate), 1),
    category: 'quick',
  },
  {
    id: 'yesterday',
    get label() {
      return t('dateWords.yesterday');
    },
    shortLabel: 'Yest',
    keywords: ['yesterday', 'yest', 'ystrdy', 'yday'],
    getDate: (baseDate = new Date()) => addDays(endOfDay(baseDate), -1),
    category: 'quick',
  },
  {
    id: 'in-2-days',
    get label() {
      return t('dateWords.inTwoDays');
    },
    shortLabel: '2d',
    keywords: ['2 days', '2d', 'two days'],
    getDate: (baseDate = new Date()) => addDays(endOfDay(baseDate), 2),
    category: 'quick',
  },
  {
    id: 'end-of-week',
    get label() {
      return t('dateWords.endOfWeek');
    },
    shortLabel: 'EOW',
    keywords: ['end of week', 'eow', 'weekend'],
    getDate: (baseDate = new Date()) =>
      endOfWeek(baseDate, { weekStartsOn: 1 }),
    category: 'week',
  },
  {
    id: 'in-1-week',
    get label() {
      return t('dateWords.inOneWeek');
    },
    shortLabel: '1w',
    keywords: ['1 week', '1w', 'one week', 'week', 'next week', 'nw'],
    getDate: (baseDate = new Date()) => addWeeks(baseDate, 1),
    category: 'week',
  },
  {
    id: 'in-2-weeks',
    get label() {
      return t('dateWords.inTwoWeeks');
    },
    shortLabel: '2w',
    keywords: ['2 weeks', '2w', 'two weeks', 'fortnight'],
    getDate: (baseDate = new Date()) => addWeeks(baseDate, 2),
    category: 'week',
  },
  {
    id: 'monday',
    get label() {
      return t('dateWords.monday');
    },
    shortLabel: 'Mon',
    keywords: ['monday', 'mon', 'mndy'],
    getDate: (baseDate = new Date()) => getNextWeekday(1, baseDate),
    category: 'weekday',
  },
  {
    id: 'tuesday',
    get label() {
      return t('dateWords.tuesday');
    },
    shortLabel: 'Tue',
    keywords: ['tuesday', 'tue', 'tues', 'tu'],
    getDate: (baseDate = new Date()) => getNextWeekday(2, baseDate),
    category: 'weekday',
  },
  {
    id: 'wednesday',
    get label() {
      return t('dateWords.wednesday');
    },
    shortLabel: 'Wed',
    keywords: ['wednesday', 'wed', 'weds', 'wednes'],
    getDate: (baseDate = new Date()) => getNextWeekday(3, baseDate),
    category: 'weekday',
  },
  {
    id: 'thursday',
    get label() {
      return t('dateWords.thursday');
    },
    shortLabel: 'Thu',
    keywords: ['thursday', 'thu', 'thur', 'thurs'],
    getDate: (baseDate = new Date()) => getNextWeekday(4, baseDate),
    category: 'weekday',
  },
  {
    id: 'friday',
    get label() {
      return t('dateWords.friday');
    },
    shortLabel: 'Fri',
    keywords: ['friday', 'fri'],
    getDate: (baseDate = new Date()) => getNextWeekday(5, baseDate),
    category: 'weekday',
  },
  {
    id: 'saturday',
    get label() {
      return t('dateWords.saturday');
    },
    shortLabel: 'Sat',
    keywords: ['saturday', 'sat'],
    getDate: (baseDate = new Date()) => getNextWeekday(6, baseDate),
    category: 'weekday',
  },
  {
    id: 'sunday',
    get label() {
      return t('dateWords.sunday');
    },
    shortLabel: 'Sun',
    keywords: ['sunday', 'sun'],
    getDate: (baseDate = new Date()) => getNextWeekday(0, baseDate),
    category: 'weekday',
  },
];

export type { DatePreset };

/** People type English dates in any interface language. */
export function englishLabel(preset: DatePreset): string {
  return inEnglish(() => preset.label);
}

/** `typed` is the query as written, when `query` is its English reading. */
export function searchPresets(query: string, typed = query): DatePreset[] {
  const normalizedQuery = query.toLowerCase().trim();
  const normalizedTyped = typed.toLowerCase().trim();

  if (!normalizedQuery) {
    return DATE_PRESETS.filter((p) => p.category !== 'weekday');
  }

  return DATE_PRESETS.filter((preset) => {
    const labels = [preset.label, englishLabel(preset)].map((label) =>
      label.toLowerCase()
    );
    if (
      labels.some(
        (label) =>
          label.includes(normalizedQuery) || label.includes(normalizedTyped)
      )
    ) {
      return true;
    }

    if (preset.shortLabel?.toLowerCase().includes(normalizedQuery)) {
      return true;
    }

    return preset.keywords.some(
      (keyword) =>
        keyword.toLowerCase().includes(normalizedQuery) ||
        normalizedQuery.includes(keyword.toLowerCase())
    );
  });
}
