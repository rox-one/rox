import { formatLocale, type TranslationKey, t } from '@app/lib/i18n';
import { formatTime } from '@core/util/date';
import type { BookingStatus } from '@service-cognition/generated/tools/types';
import { isSameDay, subDays } from 'date-fns';
import { match } from 'ts-pattern';

const ACCESS_KEYS: Record<string, TranslationKey> = {
  off: 'chatTools.accessOff',
  view: 'chatTools.accessView',
  comment: 'chatTools.accessComment',
  edit: 'chatTools.accessEdit',
  owner: 'chatTools.accessOwner',
};

/** What a tool's access level lets someone do; no level means no access. */
export function accessLabel(level: string | null | undefined): string {
  const key = ACCESS_KEYS[level ?? 'off'];
  return key ? t(key) : (level ?? '');
}

const LINK_KEYS: Record<string, TranslationKey> = {
  off: 'chatTools.linkOff',
  public: 'chatTools.linkPublic',
  team: 'chatTools.linkTeam',
};

/** Who a tool's link scope lets in; no scope means the link is off. */
export function linkScopeLabel(scope: string | null | undefined): string {
  const key = LINK_KEYS[scope?.toLowerCase() ?? 'off'];
  return key ? t(key) : (scope ?? '');
}

// The app calls a `project` a folder and an `initiative` a project.
const ENTITY_KEYS: Record<string, TranslationKey> = {
  agent_session: 'chatTools.typeAgentSession',
  ai_chat: 'chatTools.typeAgentSession',
  calendar_event: 'chatTools.typeCalendarEvent',
  call: 'chatTools.typeCall',
  channel: 'chatTools.typeChannel',
  channel_message: 'chatTools.typeMessage',
  channel_thread: 'chatTools.typeThread',
  chat: 'chatTools.typeChat',
  company: 'chatTools.typeCompany',
  contact: 'chatTools.typeContact',
  crm_company: 'chatTools.typeCompany',
  crm_contact: 'chatTools.typeContact',
  database: 'chatTools.typeDatabase',
  document: 'chatTools.typeDocument',
  email: 'chatTools.typeEmail',
  email_thread: 'chatTools.typeEmailThread',
  external_chat: 'chatTools.typeExternalChat',
  foreign_entity: 'chatTools.typeForeign',
  form: 'chatTools.typeForm',
  initiative: 'chatTools.typeProject',
  project: 'chatTools.typeFolder',
  reminder: 'chatTools.typeReminder',
  scheduled_action: 'chatTools.typeRoutine',
  skill: 'chatTools.typeSkill',
  static_file: 'chatTools.typeFile',
  task: 'chatTools.typeTask',
  team: 'chatTools.typeTeam',
  thread: 'chatTools.typeEmailThread',
  user: 'chatTools.typeUser',
};

/** The name of a tool's entity type, inside a sentence. */
export function entityTypeLabel(type: string): string {
  const key = ENTITY_KEYS[type];
  return key ? t(key) : type.replaceAll('_', ' ');
}

const ROLE_KEYS: Record<string, TranslationKey> = {
  owner: 'chatTools.roleOwner',
  admin: 'chatTools.roleAdmin',
  member: 'chatTools.roleMember',
};

/** A team member's role. */
export function teamRoleLabel(role: string): string {
  const key = ROLE_KEYS[role];
  return key ? t(key) : role.replaceAll('_', ' ');
}

const eventDay = (date: Date) =>
  new Intl.DateTimeFormat(formatLocale(), {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(date);

const eventMoment = (date: Date) => `${eventDay(date)}, ${formatTime(date)}`;

/** The span between two moments, naming the day once when they share it. */
export function formatTimeSpan(start: Date, end: Date): string {
  return `${eventMoment(start)} – ${
    isSameDay(start, end) ? formatTime(end) : eventMoment(end)
  }`;
}

/** When a calendar event a tool returned takes place. */
export function formatEventTime(
  start: string,
  end: string,
  isAllDay: boolean
): string {
  if (!isAllDay) return formatTimeSpan(new Date(start), new Date(end));
  const first = new Date(`${start}T00:00:00`);
  // The end of an all-day event is exclusive.
  const last = subDays(new Date(`${end}T00:00:00`), 1);
  return isSameDay(first, last)
    ? eventDay(first)
    : `${eventDay(first)} – ${eventDay(last)}`;
}

/** Where a booking stands. */
export function bookingStatusLabel(status: BookingStatus): string {
  return match(status)
    .with('pending', () => t('chatTools.bookingPending'))
    .with('confirmed', () => t('chatTools.bookingConfirmed'))
    .with('cancelled', () => t('chatTools.bookingCancelled'))
    .with('processing', () => t('chatTools.bookingProcessing'))
    .with('failed', () => t('chatTools.bookingFailed'))
    .exhaustive((unknown) => String(unknown));
}
