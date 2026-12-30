import { type TranslationKey, t } from '@app/lib/i18n';
import { match } from 'ts-pattern';
import type {
  FormColumnKind,
  FormEntityKind,
  QuestionWidget,
} from './form-model';

/** A question type as the builder's type menu names it. */
export type QuestionTypeId =
  | 'short'
  | 'paragraph'
  | 'number'
  | 'choice'
  | 'checkboxes'
  | 'dropdown'
  | 'file'
  | 'datetime'
  | 'date'
  | 'date-range'
  | 'url'
  | 'checkbox'
  | 'person'
  | 'document'
  | 'relation'
  | 'number-dropdown'
  | 'tags'
  | 'entity';

/** Shared categories for the question palette and type menus. */
export const QUESTION_TYPE_GROUPS = [
  {
    id: 'text',
    get label() {
      return t('formEditor.groupText');
    },
  },
  {
    id: 'choices',
    get label() {
      return t('formEditor.groupChoices');
    },
  },
  {
    id: 'details',
    get label() {
      return t('formEditor.groupDetails');
    },
  },
  {
    id: 'linked',
    get label() {
      return t('formEditor.groupLinked');
    },
  },
] as const;

/** What a type is stored as: a column kind and how it is asked. */
export type QuestionTypeChoice = {
  id: QuestionTypeId;
  label: string;
  group: (typeof QUESTION_TYPE_GROUPS)[number]['id'];
  /** A relation names its table when chosen, so it has no kind until then. */
  kind: FormColumnKind | 'pick-table';
  widget: QuestionWidget | null;
};

/** The available question types, grouped by the answer they collect. */
export const QUESTION_TYPE_CHOICES: readonly QuestionTypeChoice[] = [
  {
    id: 'short',
    get label() {
      return t('formEditor.typeShort');
    },
    group: 'text',
    kind: { type: 'text' },
    widget: 'short',
  },
  {
    id: 'paragraph',
    get label() {
      return t('formEditor.typeParagraph');
    },
    group: 'text',
    kind: { type: 'text' },
    widget: 'paragraph',
  },
  {
    id: 'choice',
    get label() {
      return t('formEditor.typeChoice');
    },
    group: 'choices',
    kind: { type: 'select', multi: false },
    widget: 'choice',
  },
  {
    id: 'checkboxes',
    get label() {
      return t('formEditor.typeCheckboxes');
    },
    group: 'choices',
    kind: { type: 'select', multi: true },
    widget: 'checkboxes',
  },
  {
    id: 'dropdown',
    get label() {
      return t('formEditor.typeDropdown');
    },
    group: 'choices',
    kind: { type: 'select', multi: false },
    widget: 'dropdown',
  },
  {
    id: 'file',
    get label() {
      return t('formEditor.typeFile');
    },
    group: 'text',
    kind: { type: 'link' },
    widget: 'file',
  },
  {
    id: 'number',
    get label() {
      return t('formEditor.number');
    },
    group: 'details',
    kind: { type: 'number' },
    widget: null,
  },
  {
    id: 'datetime',
    get label() {
      return t('formEditor.typeDateTime');
    },
    group: 'details',
    kind: { type: 'date' },
    widget: 'datetime',
  },
  {
    id: 'date',
    get label() {
      return t('formEditor.typeDate');
    },
    group: 'details',
    kind: { type: 'date' },
    widget: 'date',
  },
  {
    id: 'date-range',
    get label() {
      return t('formEditor.typeDateRange');
    },
    group: 'details',
    kind: { type: 'date_range' },
    widget: null,
  },
  {
    id: 'url',
    get label() {
      return t('formEditor.typeLink');
    },
    group: 'text',
    kind: { type: 'link' },
    widget: 'url',
  },
  {
    id: 'checkbox',
    get label() {
      return t('formEditor.typeCheckbox');
    },
    group: 'choices',
    kind: { type: 'boolean' },
    widget: null,
  },
  {
    id: 'person',
    get label() {
      return t('formEditor.typePerson');
    },
    group: 'linked',
    kind: { type: 'entity', target: 'USER', multi: false },
    widget: null,
  },
  {
    id: 'document',
    get label() {
      return t('formEditor.typeDocument');
    },
    group: 'linked',
    kind: { type: 'entity', target: 'DOCUMENT', multi: false },
    widget: null,
  },
  {
    id: 'relation',
    get label() {
      return t('formEditor.typeRow');
    },
    group: 'linked',
    kind: 'pick-table',
    widget: null,
  },
];

/** The widgets a column kind can be asked with, its default first (RFC 01 §4). */
export function widgetsFor(kind: FormColumnKind): QuestionWidget[] {
  return match(kind)
    .returnType<QuestionWidget[]>()
    .with({ type: 'text' }, () => ['short', 'paragraph'])
    .with({ type: 'date' }, () => ['datetime', 'date'])
    .with({ type: 'link' }, () => ['url', 'file'])
    .with({ type: 'select', multi: false }, () => ['choice', 'dropdown'])
    .with({ type: 'select', multi: true }, () => ['checkboxes'])
    .with({ type: 'select_number' }, () => ['dropdown'])
    .with({ type: 'tag' }, () => ['checkboxes'])
    .with(
      { type: 'number' },
      { type: 'boolean' },
      { type: 'date_range' },
      { type: 'entity' },
      { type: 'relation' },
      () => []
    )
    .exhaustive(() => []);
}

/** The widget a question shows with: its own, or its kind's default. */
export function resolvedWidget(
  kind: FormColumnKind,
  widget: QuestionWidget | null
): QuestionWidget | null {
  const fits = widgetsFor(kind);
  if (widget && fits.includes(widget)) return widget;
  return fits[0] ?? null;
}

export function widgetFits(
  kind: FormColumnKind,
  widget: QuestionWidget | null
): boolean {
  return widget === null || widgetsFor(kind).includes(widget);
}

/** What one, and several, of a kind are called; the app calls an initiative a project. */
const ENTITY_LABELS: Record<
  FormEntityKind,
  { one: TranslationKey; many: TranslationKey }
> = {
  USER: { one: 'formEditor.typePerson', many: 'formEditor.typePeople' },
  DOCUMENT: {
    one: 'formEditor.typeDocument',
    many: 'formEditor.typeDocuments',
  },
  TASK: { one: 'formEditor.typeTask', many: 'formEditor.typeTasks' },
  COMPANY: { one: 'formEditor.typeCompany', many: 'formEditor.typeCompanies' },
  CONTACT: { one: 'formEditor.typeContact', many: 'formEditor.typeContacts' },
  CALL_RECORD: { one: 'formEditor.typeCall', many: 'formEditor.typeCalls' },
  CHANNEL: { one: 'formEditor.typeChannel', many: 'formEditor.typeChannels' },
  CHAT: { one: 'formEditor.typeChat', many: 'formEditor.typeChats' },
  PROJECT: { one: 'formEditor.typeFolder', many: 'formEditor.typeFolders' },
  THREAD: { one: 'formEditor.typeThread', many: 'formEditor.typeThreads' },
  CALENDAR_EVENT: {
    one: 'formEditor.typeEvent',
    many: 'formEditor.typeEvents',
  },
  INITIATIVE: {
    one: 'formEditor.typeProject',
    many: 'formEditor.typeProjects',
  },
};

/** The type a column and widget read as in the builder. */
export function questionTypeOf(
  kind: FormColumnKind,
  widget: QuestionWidget | null
): QuestionTypeId {
  const shown = resolvedWidget(kind, widget);
  return match(kind)
    .returnType<QuestionTypeId>()
    .with({ type: 'text' }, () =>
      shown === 'paragraph' ? 'paragraph' : 'short'
    )
    .with({ type: 'number' }, () => 'number')
    .with({ type: 'boolean' }, () => 'checkbox')
    .with({ type: 'date' }, () => (shown === 'date' ? 'date' : 'datetime'))
    .with({ type: 'date_range' }, () => 'date-range')
    .with({ type: 'link' }, () => (shown === 'file' ? 'file' : 'url'))
    .with({ type: 'select', multi: false }, () =>
      shown === 'dropdown' ? 'dropdown' : 'choice'
    )
    .with({ type: 'select', multi: true }, () => 'checkboxes')
    .with({ type: 'select_number' }, () => 'number-dropdown')
    .with({ type: 'tag' }, () => 'tags')
    .with({ type: 'entity', target: 'USER', multi: false }, () => 'person')
    .with(
      { type: 'entity', target: 'DOCUMENT', multi: false },
      () => 'document'
    )
    .with({ type: 'entity' }, () => 'entity')
    .with({ type: 'relation' }, () => 'relation')
    .exhaustive(() => 'short');
}

/** The chip label of a question's type. */
export function questionTypeLabel(
  kind: FormColumnKind,
  widget: QuestionWidget | null
): string {
  const id = questionTypeOf(kind, widget);
  const listed = QUESTION_TYPE_CHOICES.find((choice) => choice.id === id);
  if (listed) return listed.label;
  return (
    match(kind)
      .with({ type: 'select_number' }, () => t('formEditor.typeNumberDropdown'))
      .with({ type: 'tag' }, () => t('formEditor.typeTags'))
      .with({ type: 'entity' }, ({ target, multi }) =>
        t(ENTITY_LABELS[target][multi ? 'many' : 'one'])
      )
      // Every other kind has a listed choice for each of its widgets.
      .with(
        { type: 'text' },
        { type: 'number' },
        { type: 'boolean' },
        { type: 'date' },
        { type: 'date_range' },
        { type: 'link' },
        { type: 'select' },
        { type: 'relation' },
        () => t('formEditor.question')
      )
      .exhaustive(() => t('formEditor.question'))
  );
}

/** Whether two kinds are the same column type, compared fact by fact. */
export function sameColumnKind(
  left: FormColumnKind,
  right: FormColumnKind
): boolean {
  return match(left)
    .with(
      { type: 'text' },
      { type: 'number' },
      { type: 'boolean' },
      { type: 'date' },
      { type: 'date_range' },
      { type: 'link' },
      { type: 'tag' },
      (one) => right.type === one.type
    )
    .with(
      { type: 'select' },
      (one) => right.type === 'select' && right.multi === one.multi
    )
    .with(
      { type: 'select_number' },
      (one) => right.type === 'select_number' && right.multi === one.multi
    )
    .with(
      { type: 'entity' },
      (one) =>
        right.type === 'entity' &&
        right.target === one.target &&
        right.multi === one.multi
    )
    .with(
      { type: 'relation' },
      (one) =>
        right.type === 'relation' &&
        right.database === one.database &&
        right.table === one.table
    )
    .exhaustive(() => false);
}

/** Whether a kind's answers are picked from options the column owns. */
export function hasOptions(kind: FormColumnKind): boolean {
  return (
    kind.type === 'select' ||
    kind.type === 'select_number' ||
    kind.type === 'tag'
  );
}
