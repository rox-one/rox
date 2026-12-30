import { formatLocale, t } from '@app/lib/i18n';

/** Short enough for a phone's one line: the time today, the day before. */
export function shortTime(value: string | null): string {
  const at = value ? new Date(value) : null;
  if (!at || Number.isNaN(at.getTime())) return t('agentRequests.unknownTime');
  const today = new Date().toDateString() === at.toDateString();
  return new Intl.DateTimeFormat(
    formatLocale(),
    today
      ? { hour: 'numeric', minute: '2-digit' }
      : { month: 'short', day: 'numeric' }
  ).format(at);
}
