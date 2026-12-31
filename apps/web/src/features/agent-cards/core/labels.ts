import { type TranslationKey, t } from '@app/lib/i18n';
import type { NamedSubType } from '@entity';
import type { CardItemType } from './types';

const DOCUMENT_KINDS: Record<string, TranslationKey> = {
  md: 'agentCards.kindDocument',
  txt: 'agentCards.kindDocument',
  spreadsheet: 'agentCards.kindSpreadsheet',
  csv: 'agentCards.kindSpreadsheet',
  xlsx: 'agentCards.kindSpreadsheet',
  pdf: 'agentCards.kindPdf',
  docx: 'agentCards.kindWordDocument',
  doc: 'agentCards.kindWordDocument',
  pptx: 'agentCards.kindPresentation',
  canvas: 'agentCards.kindCanvas',
  psd: 'agentCards.kindPhotoshopFile',
  fig: 'agentCards.kindFigmaFile',
  png: 'agentCards.kindImage',
  jpg: 'agentCards.kindImage',
  jpeg: 'agentCards.kindImage',
  gif: 'agentCards.kindImage',
  webp: 'agentCards.kindImage',
  svg: 'agentCards.kindImage',
  mp4: 'agentCards.kindVideo',
  mov: 'agentCards.kindVideo',
  webm: 'agentCards.kindVideo',
};

/** What kind of document a file type is, as a reader would name it. */
export function documentKind(fileType: string | null | undefined): string {
  return t(
    (fileType && DOCUMENT_KINDS[fileType.toLowerCase()]) ||
      'agentCards.kindDocument'
  );
}

// The app calls a `project` a folder and an `initiative` a project.
const ITEM_KINDS: Record<Exclude<CardItemType, 'document'>, TranslationKey> = {
  database: 'agentCards.kindDatabase',
  email_thread: 'agentCards.kindEmail',
  calendar_event: 'agentCards.kindEvent',
  project: 'agentCards.kindFolder',
  channel: 'agentCards.kindChannel',
  routine: 'agentCards.kindRoutine',
  form: 'agentCards.kindForm',
  initiative: 'agentCards.kindProject',
};

// A document with a subtype is that thing, whatever its file type.
const SUB_TYPE_KINDS: Record<NamedSubType, TranslationKey> = {
  task: 'agentCards.kindTask',
  snippet: 'agentCards.kindSnippet',
  skill: 'agentCards.kindSkill',
};

/** What is known of an item beyond its type, from the agent or the item. */
export type ItemKindDetail = {
  /** A document's file type: `md`, `pdf`, `canvas`. */
  fileType?: string | null;
  /** A document's subtype: a task, snippet or skill. */
  subType?: NamedSubType | null;
  /** A channel's type: a DM reads as one. */
  channelType?: string | null;
};

/** What kind of item a card shows, as a reader would name it. */
export function itemKind(
  type: CardItemType,
  detail: ItemKindDetail = {}
): string {
  if (type === 'document') {
    return detail.subType
      ? t(SUB_TYPE_KINDS[detail.subType])
      : documentKind(detail.fileType);
  }
  if (type === 'channel' && isDirectMessage(detail.channelType)) {
    return t('agentCards.kindDirectMessage');
  }
  return t(ITEM_KINDS[type]);
}

function isDirectMessage(channelType: string | null | undefined): boolean {
  return channelType === 'directMessage' || channelType === 'direct_message';
}
