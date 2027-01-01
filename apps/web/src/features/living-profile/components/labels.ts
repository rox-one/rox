import { formatLocale, t } from '@app/lib/i18n';
import type {
  ProfileChange,
  ProfileLevel,
  ProfileTopic,
} from '../core/profile';
import type { ProfileArea, ProfileSource } from '../core/route';

const capital = <T extends string>(text: T) =>
  `${text.charAt(0).toUpperCase()}${text.slice(1)}` as Capitalize<T>;

export const areaLabel = (area: ProfileArea) =>
  t(`livingProfile.area${capital(area)}`);

export const topicLabel = (topic: ProfileTopic) =>
  t(`livingProfile.topic${capital(topic)}`);

/** What the person is asked when nothing is known about a topic. */
export const topicQuestion = (topic: ProfileTopic) =>
  t(`livingProfile.ask${capital(topic)}`);

export const sourceLabel = (source: ProfileSource) =>
  t(`livingProfile.source${capital(source)}`);

/** What exactly is read from a source. */
export const sourceText = (source: ProfileSource) =>
  t(`livingProfile.source${capital(source)}Text`);

export const levelLabel = (level: ProfileLevel) =>
  t(`livingProfile.level${capital(level)}`);

export const levelText = (level: ProfileLevel) =>
  t(`livingProfile.level${capital(level)}Text`);

export const changeLabel = (change: ProfileChange) =>
  t(`livingProfile.change${capital(change)}`);

export const shortDate = (value: string | Date) =>
  new Intl.DateTimeFormat(formatLocale(), {
    day: 'numeric',
    month: 'short',
  }).format(new Date(value));

export const dateAndTime = (value: string | Date) =>
  new Intl.DateTimeFormat(formatLocale(), {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
