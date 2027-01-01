import type { SectionTone } from '@app/features/theme/site/section-tone';
import type { TranslationKey } from '@app/lib/i18n';
import AddressBookIcon from '@icon/system/regular/address-book.svg';
import BrainIcon from '@icon/system/regular/brain.svg';
import CalendarIcon from '@icon/system/regular/calendar-blank.svg';
import ChatsIcon from '@icon/system/regular/chats-circle.svg';
import CheckIcon from '@icon/system/regular/check-square.svg';
import ChecksIcon from '@icon/system/regular/checks.svg';
import ClockIcon from '@icon/system/regular/clock.svg';
import DatabaseIcon from '@icon/system/regular/database.svg';
import EnvelopeIcon from '@icon/system/regular/envelope.svg';
import FileIcon from '@icon/system/regular/file-text.svg';
import FlagIcon from '@icon/system/regular/flag.svg';
import FactoryIcon from '@icon/system/regular/git-pull-request.svg';
import KeyboardIcon from '@icon/system/regular/keyboard.svg';
import NewspaperIcon from '@icon/system/regular/newspaper.svg';
import PulseIcon from '@icon/system/regular/pulse.svg';
import PushPinIcon from '@icon/system/regular/push-pin.svg';
import RobotIcon from '@icon/system/regular/robot.svg';
import RocketIcon from '@icon/system/regular/rocket.svg';
import SparkleIcon from '@icon/system/regular/sparkle.svg';
import SunIcon from '@icon/system/regular/sun.svg';
import UsersIcon from '@icon/system/regular/users.svg';
import VideoIcon from '@icon/system/regular/video-camera.svg';
import type { Component, JSX } from 'solid-js';
import type { HomeWidgetId, HomeWidgetSpan } from './types';

/** The widget's own color, for those who want every widget to have one. */
export type HomeWidgetColor =
  | 'amber'
  | 'blue'
  | 'cyan'
  | 'green'
  | 'lime'
  | 'orange'
  | 'pink'
  | 'purple'
  | 'teal'
  | 'violet'
  | 'yellow';

/**
 * How near the person a widget lies: the request is a plate in front, the day's
 * work lies in wells, and reference material rests on the page itself.
 */
export type HomePlane = 'strip' | 'primary' | 'work' | 'quiet';

/** Where the gallery lists a widget. */
export type HomeWidgetGroup = 'work' | 'agents' | 'code' | 'rox';

/** What the gallery draws for a widget: its shape, without anyone's data. */
export type HomeWidgetPicture =
  | 'bars'
  | 'checks'
  | 'composer'
  | 'faces'
  | 'figures'
  | 'keys'
  | 'page'
  | 'quarters'
  | 'rows'
  | 'stages'
  | 'steps'
  | 'table'
  | 'timeline'
  | 'video';

export type HomeWidgetMeta = {
  id: HomeWidgetId;
  title: TranslationKey;
  plane: HomePlane;
  /** Differs from its neighbors on a Home nobody has arranged. */
  color: HomeWidgetColor;
  groups: readonly HomeWidgetGroup[];
  picture: HomeWidgetPicture;
  /** The color of the section whose data the widget shows. */
  tone?: SectionTone;
  /** What the widget shows, whose data it is and in what order. */
  hint: TranslationKey;
  icon: Component<JSX.SvgSVGAttributes<SVGSVGElement>>;
  defaultSpan: HomeWidgetSpan;
  /**
   * Whether an arrangement saved before the app had this widget shows it. What
   * a Home nobody arranged shows is in `home-layout.ts`.
   */
  defaultEnabled: boolean;
};

export const HOME_WIDGET_SPANS: readonly HomeWidgetSpan[] = [
  '1/3',
  '1/2',
  '2/3',
  'full',
];

export const HOME_WIDGET_CATALOG: readonly HomeWidgetMeta[] = [
  {
    id: 'mac-status',
    title: 'home.statusTitle',
    plane: 'strip',
    color: 'teal',
    groups: ['agents', 'code'],
    picture: 'figures',
    hint: 'home.statusHint',
    icon: PulseIcon,
    defaultSpan: 'full',
    defaultEnabled: true,
  },
  {
    id: 'ask-rox',
    title: 'home.askTitle',
    plane: 'primary',
    color: 'blue',
    groups: ['agents'],
    picture: 'composer',
    hint: 'home.askHint',
    icon: SparkleIcon,
    defaultSpan: '2/3',
    defaultEnabled: true,
  },
  {
    id: 'recent-sessions',
    title: 'home.sessionsTitle',
    plane: 'work',
    color: 'violet',
    groups: ['agents'],
    picture: 'rows',
    hint: 'home.sessionsHint',
    icon: RobotIcon,
    defaultSpan: '1/3',
    defaultEnabled: true,
  },
  {
    id: 'my-tasks',
    title: 'home.tasksTitle',
    plane: 'work',
    color: 'green',
    groups: ['work'],
    picture: 'checks',
    tone: 'task',
    hint: 'home.tasksOpenHint',
    icon: CheckIcon,
    defaultSpan: '1/2',
    defaultEnabled: true,
  },
  {
    id: 'team-chats',
    title: 'home.chatsTitle',
    plane: 'work',
    color: 'cyan',
    groups: ['work'],
    picture: 'faces',
    tone: 'mail',
    hint: 'home.chatsHint',
    icon: ChatsIcon,
    defaultSpan: '1/2',
    defaultEnabled: true,
  },
  {
    id: 'drive-pinned',
    title: 'home.pinsTitle',
    plane: 'quiet',
    color: 'amber',
    groups: ['work'],
    picture: 'rows',
    tone: 'doc',
    hint: 'home.pinsHint',
    icon: PushPinIcon,
    defaultSpan: '1/2',
    defaultEnabled: true,
  },
  {
    id: 'agents-mail',
    title: 'home.agentsMailTitle',
    plane: 'work',
    color: 'pink',
    groups: ['agents', 'work'],
    picture: 'rows',
    tone: 'mail',
    hint: 'home.agentsMailHint',
    icon: EnvelopeIcon,
    defaultSpan: '1/2',
    defaultEnabled: true,
  },
  {
    id: 'shortcuts',
    title: 'home.shortcutsTitle',
    plane: 'quiet',
    color: 'lime',
    groups: ['rox'],
    picture: 'keys',
    hint: 'home.shortcutsHint',
    icon: KeyboardIcon,
    defaultSpan: '1/3',
    defaultEnabled: true,
  },
  {
    id: 'video-lessons',
    title: 'home.videosTitle',
    plane: 'quiet',
    color: 'orange',
    groups: ['rox'],
    picture: 'video',
    hint: 'home.videosHint',
    icon: VideoIcon,
    defaultSpan: '2/3',
    defaultEnabled: true,
  },
  {
    id: 'drive-recent',
    title: 'home.recentFilesTitle',
    plane: 'quiet',
    color: 'yellow',
    groups: ['work'],
    picture: 'rows',
    tone: 'doc',
    hint: 'home.recentFilesHint',
    icon: FileIcon,
    defaultSpan: '1/2',
    defaultEnabled: false,
  },
  {
    id: 'pinned-bases',
    title: 'home.basesTitle',
    plane: 'quiet',
    color: 'purple',
    groups: ['work'],
    picture: 'table',
    tone: 'doc',
    hint: 'home.basesHint',
    icon: DatabaseIcon,
    defaultSpan: '1/3',
    defaultEnabled: false,
  },
  {
    id: 'crm-pipeline',
    title: 'home.crmTitle',
    plane: 'work',
    color: 'pink',
    groups: ['work'],
    picture: 'faces',
    tone: 'mail',
    hint: 'home.crmHint',
    icon: AddressBookIcon,
    defaultSpan: '1/3',
    defaultEnabled: false,
  },
  {
    id: 'today-calendar',
    title: 'home.meetingsTitle',
    plane: 'work',
    color: 'orange',
    groups: ['work'],
    picture: 'timeline',
    tone: 'call',
    hint: 'home.meetingsHint',
    icon: CalendarIcon,
    defaultSpan: '1/3',
    defaultEnabled: false,
  },
  {
    id: 'feed',
    title: 'home.feedTitle',
    plane: 'quiet',
    color: 'purple',
    groups: ['rox'],
    picture: 'page',
    hint: 'home.feedHint',
    icon: NewspaperIcon,
    defaultSpan: '1/2',
    defaultEnabled: false,
  },
  {
    id: 'mail-assistant',
    title: 'homeWidgets.mailTitle',
    plane: 'work',
    color: 'blue',
    groups: ['work'],
    picture: 'faces',
    tone: 'mail',
    hint: 'homeWidgets.mailHint',
    icon: EnvelopeIcon,
    defaultSpan: '1/2',
    defaultEnabled: false,
  },
  {
    id: 'session-review',
    title: 'homeWidgets.sessionsTitle',
    plane: 'work',
    color: 'pink',
    groups: ['agents', 'code'],
    picture: 'checks',
    hint: 'homeWidgets.sessionsHint',
    icon: ChecksIcon,
    defaultSpan: '1/2',
    defaultEnabled: false,
  },
  {
    id: 'team-online',
    title: 'home.teamOnlineTitle',
    plane: 'work',
    color: 'teal',
    groups: ['work'],
    picture: 'faces',
    hint: 'home.teamOnlineHint',
    icon: UsersIcon,
    defaultSpan: '1/3',
    defaultEnabled: false,
  },
  {
    id: 'day-timeline',
    title: 'home.dayTitle',
    plane: 'work',
    color: 'amber',
    groups: ['work'],
    picture: 'timeline',
    tone: 'call',
    hint: 'home.dayHint',
    icon: ClockIcon,
    defaultSpan: 'full',
    defaultEnabled: false,
  },
  {
    id: 'day-summary',
    title: 'home.summaryTitle',
    plane: 'work',
    color: 'green',
    groups: ['work'],
    picture: 'figures',
    tone: 'task',
    hint: 'home.summaryHint',
    icon: FlagIcon,
    defaultSpan: 'full',
    defaultEnabled: false,
  },
  {
    id: 'work-factory',
    title: 'home.factoryTitle',
    plane: 'work',
    color: 'violet',
    groups: ['agents', 'code'],
    picture: 'stages',
    hint: 'home.factoryHint',
    icon: FactoryIcon,
    defaultSpan: 'full',
    defaultEnabled: false,
  },
  {
    id: 'day-hero',
    title: 'home.heroTitle',
    plane: 'strip',
    color: 'teal',
    groups: ['work'],
    picture: 'quarters',
    hint: 'home.heroHint',
    icon: SunIcon,
    defaultSpan: 'full',
    defaultEnabled: false,
  },
  {
    id: 'first-steps',
    title: 'home.stepsTitle',
    plane: 'strip',
    color: 'lime',
    groups: ['rox'],
    picture: 'steps',
    hint: 'home.stepsHint',
    icon: RocketIcon,
    defaultSpan: 'full',
    defaultEnabled: false,
  },
  {
    id: 'living-profile',
    title: 'livingProfile.widgetTitle',
    plane: 'work',
    color: 'pink',
    groups: ['agents', 'rox'],
    picture: 'figures',
    hint: 'livingProfile.widgetHint',
    icon: BrainIcon,
    defaultSpan: '1/2',
    defaultEnabled: false,
  },
];

export const HOME_WIDGET_META_MAP = Object.fromEntries(
  HOME_WIDGET_CATALOG.map((meta) => [meta.id, meta])
) as Record<HomeWidgetId, HomeWidgetMeta>;
