import { formatLocale, t } from '@app/lib/i18n';
import { For } from 'solid-js';
import { formatBytes } from './types';

/** How a disk is taken up: one bar, then what each part of it means. */
export function StorageMeter(props: {
  quotaBytes: number;
  usedPersonalBytes: number;
  teamUsedBytes: number;
  freeBytes: number;
}) {
  const size = (bytes: number) => formatBytes(bytes, formatLocale());
  const used = () => props.usedPersonalBytes + props.teamUsedBytes;
  const share = (bytes: number) =>
    props.quotaBytes > 0
      ? Math.min(100, Math.max(0, (bytes / props.quotaBytes) * 100))
      : 0;
  // A few megabytes of a terabyte are still something to see.
  const width = (bytes: number) => (bytes > 0 ? Math.max(1, share(bytes)) : 0);
  const summary = () =>
    t('roxAccount.storageUsedOf', {
      used: size(used()),
      total: size(props.quotaBytes),
    });

  return (
    <div class="flex flex-col gap-4 px-4 py-4">
      <div class="flex flex-wrap items-baseline gap-x-2 tabular-nums">
        <span class="text-3xl font-medium tracking-tight text-ink">
          {size(used())}
        </span>
        <span class="text-base text-ink-muted">
          {t('roxAccount.storageOfTotal', { total: size(props.quotaBytes) })}
        </span>
      </div>
      <div
        role="meter"
        aria-label={t('roxAccount.storageMeterLabel')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(share(used()))}
        aria-valuetext={summary()}
        class="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full bg-active"
      >
        <span
          class="h-full bg-accent transition-[width] duration-300 ease-out motion-reduce:transition-none"
          style={{ width: `${width(props.usedPersonalBytes)}%` }}
        />
        <span
          class="h-full bg-accent/45 transition-[width] duration-300 ease-out motion-reduce:transition-none"
          style={{ width: `${width(props.teamUsedBytes)}%` }}
        />
      </div>
      <dl class="grid gap-3 @[460px]:grid-cols-3">
        <For
          each={[
            {
              dot: 'bg-accent',
              label: t('roxAccount.overviewStorageMyFiles'),
              bytes: () => props.usedPersonalBytes,
            },
            {
              dot: 'bg-accent/45',
              label: t('roxAccount.overviewStorageTeamShare'),
              bytes: () => props.teamUsedBytes,
            },
            {
              dot: 'bg-active',
              label: t('roxAccount.overviewStorageFree'),
              bytes: () => props.freeBytes,
            },
          ]}
        >
          {(part) => (
            <div class="flex min-w-0 items-baseline justify-between gap-3 @[460px]:flex-col @[460px]:items-start @[460px]:justify-start @[460px]:gap-1">
              <dt class="flex min-w-0 items-center gap-2 text-sm text-ink-muted">
                <span
                  aria-hidden="true"
                  class={`size-2 shrink-0 rounded-full ${part.dot}`}
                />
                {part.label}
              </dt>
              <dd class="shrink-0 text-base text-ink tabular-nums">
                {size(part.bytes())}
              </dd>
            </div>
          )}
        </For>
      </dl>
    </div>
  );
}
