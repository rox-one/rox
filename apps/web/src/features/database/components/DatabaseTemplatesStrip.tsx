import { type TranslationKey, t } from '@app/lib/i18n';
import { usePreference } from '@app/preferences/use-preference';
import CalendarBlankIcon from '@icon/system/regular/calendar-blank.svg';
import DatabaseIcon from '@icon/system/regular/database.svg';
import KanbanIcon from '@icon/system/regular/kanban.svg';
import PushPinIcon from '@icon/system/regular/push-pin.svg';
import PushPinSlashIcon from '@icon/system/regular/push-pin-slash.svg';
import TableIcon from '@icon/system/regular/table.svg';
import UserPlusIcon from '@icon/system/regular/user-plus.svg';
import { type Component, createMemo, For, Show } from 'solid-js';

export const PINNED_BASES_STORAGE_KEY = 'macro:drive:pinned-bases:v1';

export type DatabaseTemplateId =
  | 'sales-crm'
  | 'roadmap-okr'
  | 'hiring'
  | 'content-plan';

export type DatabaseTemplate = {
  id: DatabaseTemplateId;
  title: TranslationKey;
  description: TranslationKey;
  fields: readonly TranslationKey[];
  icon: Component<{ class?: string; 'aria-hidden'?: boolean }>;
};

export const DATABASE_TEMPLATES: readonly DatabaseTemplate[] = [
  {
    id: 'sales-crm',
    title: 'drive.salesTemplate',
    description: 'drive.salesTemplateHint',
    fields: [
      'drive.fieldCompany',
      'drive.fieldStage',
      'drive.fieldAmount',
      'drive.fieldOwner',
    ],
    icon: TableIcon,
  },
  {
    id: 'roadmap-okr',
    title: 'drive.roadmapTemplate',
    description: 'drive.roadmapTemplateHint',
    fields: [
      'drive.fieldGoal',
      'drive.fieldQuarter',
      'drive.fieldProgress',
      'drive.fieldStatus',
    ],
    icon: KanbanIcon,
  },
  {
    id: 'hiring',
    title: 'drive.hiringTemplate',
    description: 'drive.hiringTemplateHint',
    fields: [
      'drive.fieldCandidate',
      'drive.fieldRole',
      'drive.fieldStage',
      'drive.fieldScore',
    ],
    icon: UserPlusIcon,
  },
  {
    id: 'content-plan',
    title: 'drive.contentTemplate',
    description: 'drive.contentTemplateHint',
    fields: [
      'drive.fieldTopic',
      'drive.fieldChannel',
      'drive.fieldDate',
      'drive.fieldStatus',
    ],
    icon: CalendarBlankIcon,
  },
];

export type PinnedBaseSummary = {
  id: string;
  name: string;
  recordCount?: number;
};

/**
 * Persisted pinned databases helper.
 */
export function usePinnedBases() {
  const [pinnedBaseIds, setPinnedBaseIds] = usePreference<string[]>(
    PINNED_BASES_STORAGE_KEY,
    { default: [] }
  );

  const isPinned = (baseId: string) => pinnedBaseIds().includes(baseId);

  const togglePin = (baseId: string) => {
    setPinnedBaseIds((prev) =>
      prev.includes(baseId)
        ? prev.filter((id) => id !== baseId)
        : [...prev, baseId]
    );
  };

  return { pinnedBaseIds, setPinnedBaseIds, isPinned, togglePin };
}

export type DatabaseTemplatesStripProps = {
  onSelectTemplate?: (template: DatabaseTemplate) => void;
  /** Optional list of workspace bases for rendering the pinned bases helper section. */
  bases?: readonly PinnedBaseSummary[];
  onOpenBase?: (baseId: string) => void;
  class?: string;
};

/**
 * 4-card Bases template gallery plus an optional pinned bases section.
 */
export function DatabaseTemplatesStrip(props: DatabaseTemplatesStripProps) {
  const { pinnedBaseIds, togglePin } = usePinnedBases();

  const pinnedBases = createMemo(() => {
    const bases = props.bases ?? [];
    const byId = new Map(bases.map((base) => [base.id, base]));
    return pinnedBaseIds()
      .map((id) => byId.get(id))
      .filter((base): base is PinnedBaseSummary => Boolean(base));
  });

  return (
    <section
      aria-label={t('drive.baseTemplates')}
      class={`flex flex-col gap-3 ${props.class ?? ''}`}
    >
      <div class="flex items-center justify-between gap-2">
        <h2 class="text-xs font-medium text-ink-muted">
          {t('drive.baseTemplates')}
        </h2>
      </div>

      <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        <For each={DATABASE_TEMPLATES}>
          {(template) => {
            const Icon = template.icon;
            return (
              <button
                type="button"
                data-template-id={template.id}
                onClick={() => props.onSelectTemplate?.(template)}
                class="group flex flex-col gap-2 rounded-xl border border-card-line bg-card-fill p-3 text-left transition-colors hover:bg-card-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/20"
              >
                <span class="flex size-8 items-center justify-center rounded-lg border border-card-line bg-card-fill text-ink-muted transition-colors group-hover:text-ink">
                  <Icon aria-hidden={true} class="size-4" />
                </span>
                <div class="flex flex-col gap-0.5">
                  <span class="text-sm font-medium text-ink">
                    {t(template.title)}
                  </span>
                  <span class="text-xs leading-snug text-ink-extra-muted">
                    {t(template.description)}
                  </span>
                </div>
                <div class="flex flex-wrap gap-1 pt-0.5">
                  <For each={template.fields}>
                    {(field) => (
                      <span class="rounded-md bg-hover px-1.5 py-0.5 text-[10px] font-medium text-ink-muted">
                        {t(field)}
                      </span>
                    )}
                  </For>
                </div>
              </button>
            );
          }}
        </For>
      </div>

      <Show when={pinnedBases().length > 0}>
        <section
          aria-label={t('drive.pinnedBases')}
          class="flex flex-col gap-1.5 pt-1"
        >
          <div class="flex items-center gap-1.5 text-xs font-medium text-ink-muted">
            <PushPinIcon aria-hidden="true" class="size-3.5" />
            <span>{t('drive.pinnedBases')}</span>
          </div>
          <div class="flex flex-wrap gap-2">
            <For each={pinnedBases()}>
              {(base) => (
                <div class="inline-flex items-center gap-1.5 rounded-xl border border-card-line bg-card-fill px-2.5 py-1.5">
                  <button
                    type="button"
                    onClick={() => props.onOpenBase?.(base.id)}
                    class="inline-flex items-center gap-1.5 text-xs font-medium text-ink hover:underline"
                  >
                    <DatabaseIcon
                      aria-hidden="true"
                      class="size-3.5 text-ink-muted"
                    />
                    <span>{base.name}</span>
                    <Show when={typeof base.recordCount === 'number'}>
                      <span class="rounded-full bg-hover px-1.5 py-0.5 text-[10px] text-ink-muted">
                        {base.recordCount}
                      </span>
                    </Show>
                  </button>
                  <button
                    type="button"
                    aria-label={t('drive.unpinBase', { name: base.name })}
                    onClick={() => togglePin(base.id)}
                    class="inline-flex size-5 items-center justify-center rounded text-ink-extra-muted hover:bg-hover hover:text-ink"
                  >
                    <PushPinSlashIcon aria-hidden="true" class="size-3" />
                  </button>
                </div>
              )}
            </For>
          </div>
        </section>
      </Show>
    </section>
  );
}
