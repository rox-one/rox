import {
  formatLocale,
  inEnglishWhen,
  interfaceLanguage,
  t,
} from '@app/lib/i18n';
import { differenceInCalendarDays, format } from 'date-fns';
import { match } from 'ts-pattern';
import type { ParsedDuration } from './dateParser';
import type { ParsedTime } from './parseTime';

/** English for text that is saved, whatever language its author reads. */
export type LabelLanguage = { english?: boolean };

const readsEnglish = (language?: LabelLanguage) =>
  language?.english || interfaceLanguage() === 'en';

const formats = new Map<string, Intl.DateTimeFormat>();

/** The date in the interface language, with formatters kept: lists draw many. */
function localDate(date: Date, options: Intl.DateTimeFormatOptions): string {
  const locale = formatLocale();
  // Intl throws on a date it cannot read; a mention may hold one.
  if (Number.isNaN(date.getTime())) return date.toLocaleDateString(locale);
  const key = `${locale}|${JSON.stringify(options)}`;
  let formatter = formats.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, options);
    formats.set(key, formatter);
  }
  return formatter.format(date);
}

const TIME: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' };

/** "Today", "Tomorrow" or "Yesterday"; undefined for any other day. */
function nearDay(days: number, language?: LabelLanguage): string | undefined {
  return inEnglishWhen(language?.english, () =>
    match(days)
      .with(-1, () => t('dateWords.yesterday'))
      .with(0, () => t('dateWords.today'))
      .with(1, () => t('dateWords.tomorrow'))
      .otherwise(() => undefined)
  );
}

/** A date with its weekday, and its year unless it is within the next month. */
export function formatDate(date: Date, language?: LabelLanguage): string {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = differenceInCalendarDays(date, today);
  if (days === 0 || days === 1) return nearDay(days, language)!;

  const oneMonthFromNow = new Date(today);
  oneMonthFromNow.setMonth(oneMonthFromNow.getMonth() + 1);
  const dateOnly = new Date(date);
  dateOnly.setHours(0, 0, 0, 0);

  const options: Intl.DateTimeFormatOptions = {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(dateOnly < today || dateOnly > oneMonthFromNow
      ? { year: 'numeric' }
      : {}),
  };
  return readsEnglish(language)
    ? date.toLocaleDateString('en-US', options)
    : localDate(date, options);
}

/**
 * Day-relative label for dates near now ("Today", "Yesterday", "2 days ago",
 * "Tomorrow", "In 2 days"), falling back to `formatDate` beyond that window.
 */
export function formatRelativeDay(
  date: Date,
  language?: LabelLanguage
): string {
  const days = differenceInCalendarDays(date, new Date());
  return (
    nearDay(days, language) ??
    inEnglishWhen(language?.english, () =>
      match(days)
        .with(-2, () => t('dateWords.twoDaysAgo'))
        .with(2, () => t('dateWords.inTwoDays'))
        .otherwise(() => undefined)
    ) ??
    formatDate(date, language)
  );
}

/** Full date for a mention tooltip, with the time of day for dates near now. */
export function formatTooltipDate(date: Date): string {
  const near = Math.abs(differenceInCalendarDays(date, new Date())) <= 5;
  const options: Intl.DateTimeFormatOptions = {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    ...(near ? TIME : {}),
  };
  return readsEnglish()
    ? date.toLocaleDateString('en-US', { ...options, hour12: true })
    : localDate(date, options);
}

/** A date for display with relative context, and its time of day. */
export function formatDateWithContext(
  date: Date,
  baseDate: Date = new Date(),
  showTime = true,
  language?: LabelLanguage
): string {
  const days = differenceInCalendarDays(date, baseDate);
  const english = readsEnglish(language);

  const near = nearDay(days, language);
  if (near) {
    if (!showTime) return near;
    return `${near}, ${english ? format(date, 'h:mm a') : localDate(date, TIME)}`;
  }

  const thisWeek = days > 0 && days <= 7;
  const sameYear = date.getFullYear() === baseDate.getFullYear();
  if (!english) {
    return localDate(date, {
      month: 'short',
      day: 'numeric',
      ...(thisWeek ? { weekday: 'long' } : {}),
      ...(thisWeek || sameYear ? {} : { year: 'numeric' }),
      ...(showTime ? TIME : {}),
    });
  }
  const dayPattern = match({ thisWeek, sameYear })
    .with({ thisWeek: true }, () => 'EEEE, MMM d')
    .with({ sameYear: true }, () => 'MMM d')
    .otherwise(() => 'MMM d, yyyy');
  return format(date, showTime ? `${dayPattern} 'at' h:mm a` : dayPattern);
}

/** A typed time for display: "9 AM", "3:30 PM", or as the language writes it. */
export function formatParsedTime(time: ParsedTime): string {
  const at = new Date();
  at.setHours(time.hours, time.minutes, 0, 0);
  if (!readsEnglish()) return localDate(at, TIME);
  return format(at, time.minutes === 0 ? 'h a' : 'h:mm a');
}

/** How far ahead a typed length of time is: "3 days from now". */
export function formatDurationFromNow(duration: ParsedDuration): string {
  const count = duration.value;
  return match(duration.unit)
    .with('ms', () => t('dateWords.millisecondsFromNow', { count }))
    .with('s', () => t('dateWords.secondsFromNow', { count }))
    .with('min', () => t('dateWords.minutesFromNow', { count }))
    .with('h', () => t('dateWords.hoursFromNow', { count }))
    .with('d', () => t('dateWords.daysFromNow', { count }))
    .with('w', () => t('dateWords.weeksFromNow', { count }))
    .with('m', () => t('dateWords.monthsFromNow', { count }))
    .with('y', () => t('dateWords.yearsFromNow', { count }))
    .exhaustive();
}
