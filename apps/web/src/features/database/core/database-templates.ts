import type { TranslationKey } from '@app/lib/i18n';
import type { OpColumnKind } from '@core/database-sql/generated/types';

export type DatabaseTemplateId =
  | 'sales-crm'
  | 'roadmap-okr'
  | 'hiring'
  | 'content-plan';

type TemplateFieldType =
  | { type: 'text' | 'number' | 'percentage' | 'date' | 'person' }
  | { type: 'choice'; options: readonly TranslationKey[] };

export type DatabaseTemplate = {
  id: DatabaseTemplateId;
  title: TranslationKey;
  description: TranslationKey;
  /** The field that names a row. */
  titleField: TranslationKey;
  /** The other fields, in column order. */
  fields: readonly (TemplateFieldType & { label: TranslationKey })[];
};

const STATUS_FIELD = {
  label: 'drive.fieldStatus',
  type: 'choice',
  options: ['drive.statusPlanned', 'drive.statusActive', 'drive.statusDone'],
} as const;

export const DATABASE_TEMPLATES: readonly DatabaseTemplate[] = [
  {
    id: 'sales-crm',
    title: 'drive.salesTemplate',
    description: 'drive.salesTemplateHint',
    titleField: 'drive.fieldCompany',
    fields: [
      {
        label: 'drive.fieldStage',
        type: 'choice',
        options: [
          'drive.stageNew',
          'drive.stageTalks',
          'drive.stageWon',
          'drive.stageLost',
        ],
      },
      { label: 'drive.fieldAmount', type: 'number' },
      { label: 'drive.fieldOwner', type: 'person' },
    ],
  },
  {
    id: 'roadmap-okr',
    title: 'drive.roadmapTemplate',
    description: 'drive.roadmapTemplateHint',
    titleField: 'drive.fieldGoal',
    fields: [
      { label: 'drive.fieldQuarter', type: 'text' },
      { label: 'drive.fieldProgress', type: 'percentage' },
      STATUS_FIELD,
    ],
  },
  {
    id: 'hiring',
    title: 'drive.hiringTemplate',
    description: 'drive.hiringTemplateHint',
    titleField: 'drive.fieldCandidate',
    fields: [
      { label: 'drive.fieldRole', type: 'text' },
      {
        label: 'drive.fieldStage',
        type: 'choice',
        options: [
          'drive.stageApplied',
          'drive.stageInterview',
          'drive.stageOffer',
          'drive.stageHired',
          'drive.stageDeclined',
        ],
      },
      { label: 'drive.fieldScore', type: 'number' },
    ],
  },
  {
    id: 'content-plan',
    title: 'drive.contentTemplate',
    description: 'drive.contentTemplateHint',
    titleField: 'drive.fieldTopic',
    fields: [
      { label: 'drive.fieldChannel', type: 'text' },
      { label: 'drive.fieldDate', type: 'date' },
      STATUS_FIELD,
    ],
  },
];

/** The first table of a new database, as its creation takes it. */
export type TemplateStart = {
  name: string;
  titleColumn: string;
  columns: { name: string; type: OpColumnKind; options?: string[] }[];
};

/** What a new database of this template holds, named in the language of `t`. */
export function templateStart(
  template: DatabaseTemplate,
  t: (key: TranslationKey) => string
): TemplateStart {
  return {
    name: t(template.title),
    titleColumn: t(template.titleField),
    columns: template.fields.map((field) =>
      field.type === 'choice'
        ? {
            name: t(field.label),
            type: { type: 'select', multi: false },
            options: field.options.map((option) => t(option)),
          }
        : {
            name: t(field.label),
            type:
              field.type === 'person'
                ? { type: 'entity', target: 'USER', multi: false }
                : { type: field.type },
          }
    ),
  };
}
