import type { JSX } from 'solid-js';

export type HomeWidgetId =
  | 'mac-status'
  | 'ask-rox'
  | 'recent-sessions'
  | 'shortcuts'
  | 'video-lessons'
  | 'drive-pinned'
  | 'drive-recent'
  | 'team-chats'
  | 'my-tasks'
  | 'agents-mail'
  | 'pinned-bases'
  | 'crm-pipeline'
  | 'today-calendar'
  | 'feed'
  | 'mail-assistant'
  | 'session-review'
  | 'team-online'
  | 'day-timeline'
  | 'day-summary'
  | 'work-factory'
  | 'day-hero'
  | 'first-steps'
  | 'living-profile';

/** A panel of a plugin, put on Home as a widget. */
export type PluginWidgetId = `ext-${string}`;

/** A chart of a database, which its id describes in full. */
export type ChartWidgetId = `chart-${string}`;

/** Whatever can have a place on Home. */
export type HomeWidgetKey = HomeWidgetId | PluginWidgetId | ChartWidgetId;

export type HomeWidgetSpan = '1/3' | '1/2' | '2/3' | 'full';

export type HomeDockPanel = 'none' | 'activity';

export type HomeWidgetConfig = {
  id: HomeWidgetKey;
  enabled: boolean;
  order: number;
  span: HomeWidgetSpan;
};

export type HomeLayoutPrefs = {
  version: 1;
  widgets: HomeWidgetConfig[];
  activeDockPanel: HomeDockPanel;
  showActivityToggle: boolean;
  /** `widgets` is a copy of what the server has, not a choice kept only here. */
  synced: boolean;
};

/** What a row shows in columns, where the theme draws a list as a ledger. */
export type HomeLedgerParts = {
  /** What the row is or how it stands, before its name. */
  lead?: () => JSX.Element;
  /** The lead takes a press of its own, such as a task's status. */
  leadActs?: boolean;
  /** Weaker text on the name's line, such as a sender and their words. */
  note?: () => JSX.Element;
  /** A second line, only for what is still going on. */
  below?: () => JSX.Element;
  /** What the row waits for or failed at, in words. */
  state?: () => JSX.Element;
  /** A small sign before the time, such as a priority. */
  mark?: () => JSX.Element;
  /** Holds something the person has not read. */
  fresh?: boolean;
  /** What the lead's icon says, for a screen reader. */
  kind?: string;
  /** The row's date has passed. */
  late?: boolean;
  /** The row was added while the list was on screen. */
  arrived?: boolean;
};

/** A row of a list widget. */
export type HomeListItem = {
  id: string;
  label: string;
  /** A face or a color before the name, in every theme. */
  lead?: () => JSX.Element;
  detail?: string;
  badge?: string;
  /** The badge names what is so right now, such as a person online. */
  live?: boolean;
  onClick?: () => void;
  /**
   * What the person can do about the row, under it. One function for all rows,
   * so that a refresh of the list keeps what is drawn there.
   */
  below?: (id: string) => JSX.Element;
  ledger?: HomeLedgerParts;
};

/**
 * What a list widget knows about its list. `ready` with no items is an
 * answer: there is nothing. The other two states never say that.
 */
export type HomeListStatus = 'loading' | 'error' | 'ready';

export type HomeListState = {
  status: HomeListStatus;
  items: readonly HomeListItem[];
  /** The rows are the last saved ones: refreshing them failed. */
  stale?: boolean;
  /** When the server last answered, once it has since Home opened. */
  checkedAt?: Date;
  retry?: () => void;
  /** What has just happened in the list, for a screen reader. */
  announcement?: string;
};
