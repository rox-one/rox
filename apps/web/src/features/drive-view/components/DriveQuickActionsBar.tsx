import { type TranslationKey, t } from '@app/lib/i18n';
import DatabaseIcon from '@icon/system/regular/database.svg';
import FilePlusIcon from '@icon/system/regular/file-plus.svg';
import LayoutIcon from '@icon/system/regular/layout.svg';
import UploadSimpleIcon from '@icon/system/regular/upload-simple.svg';
import { type Component, For } from 'solid-js';

export type DriveQuickActionId = 'create' | 'upload' | 'new-base' | 'templates';

export type DriveQuickActionsBarProps = {
  onCreate?: () => void;
  onUpload?: () => void;
  onNewBase?: () => void;
  onTemplates?: () => void;
  class?: string;
};

type QuickActionItem = {
  id: DriveQuickActionId;
  label: TranslationKey;
  description: TranslationKey;
  icon: Component<{ class?: string; 'aria-hidden'?: boolean }>;
  onClick: (props: DriveQuickActionsBarProps) => void;
};

const QUICK_ACTIONS: readonly QuickActionItem[] = [
  {
    id: 'create',
    label: 'drive.quickCreate',
    description: 'drive.quickCreateHint',
    icon: FilePlusIcon,
    onClick: (props) => props.onCreate?.(),
  },
  {
    id: 'upload',
    label: 'drive.quickUpload',
    description: 'drive.quickUploadHint',
    icon: UploadSimpleIcon,
    onClick: (props) => props.onUpload?.(),
  },
  {
    id: 'new-base',
    label: 'drive.quickNewBase',
    description: 'drive.quickNewBaseHint',
    icon: DatabaseIcon,
    onClick: (props) => props.onNewBase?.(),
  },
  {
    id: 'templates',
    label: 'drive.quickTemplates',
    description: 'drive.quickTemplatesHint',
    icon: LayoutIcon,
    onClick: (props) => props.onTemplates?.(),
  },
];

/**
 * 4 crisp quick-action tiles displayed at the top of Drive:
 * create, upload, new database, templates.
 */
export function DriveQuickActionsBar(props: DriveQuickActionsBarProps) {
  return (
    <section
      aria-label={t('drive.quickActions')}
      class={`grid grid-cols-2 gap-2 sm:grid-cols-4 ${props.class ?? ''}`}
    >
      <For each={QUICK_ACTIONS}>
        {(action) => {
          const Icon = action.icon;
          return (
            <button
              type="button"
              data-quick-action={action.id}
              onClick={() => action.onClick(props)}
              class="group flex items-center gap-2.5 rounded-xl border border-card-line bg-card-fill px-3 py-2.5 text-left transition-colors hover:bg-card-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/20"
            >
              <span class="flex size-8 shrink-0 items-center justify-center rounded-lg border border-card-line bg-card-fill text-ink-muted transition-colors group-hover:text-ink">
                <Icon aria-hidden={true} class="size-4" />
              </span>
              <span class="flex min-w-0 flex-col">
                <span class="truncate text-sm font-medium leading-tight text-ink">
                  {t(action.label)}
                </span>
                <span class="truncate text-[11px] leading-tight text-ink-extra-muted">
                  {t(action.description)}
                </span>
              </span>
            </button>
          );
        }}
      </For>
    </section>
  );
}
