import { t } from '@app/lib/i18n';
import { Skeleton } from '@ui/components/Skeleton';
import { Show } from 'solid-js';

/** The records area of an embedded database, at the height it loads into. */
export function DatabaseGridSkeleton() {
  return (
    <Skeleton.Table
      label={t('databaseView.loadingRecords')}
      class="rounded-lg border border-edge-frame"
      rows={3}
      columns={2}
      toolbar={false}
    />
  );
}

/**
 * An embedded database before its code loads, drawn like `DocumentDatabase`'s
 * card so the document does not move when it arrives.
 */
export function DatabaseCardSkeleton(props: { collapsed?: boolean }) {
  return (
    <div
      role="region"
      aria-label={t('databaseEditor.database')}
      class="my-2 overflow-hidden"
    >
      <Skeleton.Root label={t('databaseEditor.loadingDatabase')}>
        <div class="flex min-h-10 min-w-0 items-center gap-2 py-1">
          <Skeleton.Box radius="sm" class="size-4" />
          <span class="min-w-0 flex-1 truncate text-sm font-semibold">
            {t('databaseEditor.database')}
          </span>
        </div>
        <Show when={!props.collapsed}>
          <DatabaseGridSkeleton />
        </Show>
      </Skeleton.Root>
    </div>
  );
}
