import { t } from '@app/lib/i18n';
import CheckIcon from '@icon/system/regular/check.svg';
import { cn } from '@ui/utils/classname';
import { For, Show } from 'solid-js';
import { PROFILE_LEVELS, type ProfileOverview } from '../core/profile';
import { levelLabel, levelText } from './labels';

/** The five levels, where the app stands, and what the next one takes. */
export function LevelTrack(props: {
  understanding: ProfileOverview['understanding'];
}) {
  const now = () => PROFILE_LEVELS.indexOf(props.understanding.level);
  const next = () => PROFILE_LEVELS[now() + 1];
  return (
    <section aria-label={t('livingProfile.levels')} class="flex flex-col gap-3">
      <ol class="grid grid-cols-1 gap-2 @lg:grid-cols-5">
        <For each={PROFILE_LEVELS}>
          {(level, index) => (
            <li
              aria-current={index() === now() ? 'step' : undefined}
              class={cn(
                'flex min-w-0 flex-col gap-1 rounded-xl border border-edge-muted p-3',
                index() === now() && 'border-transparent bg-accent-bg',
                index() > now() && 'border-dashed'
              )}
            >
              <span class="flex items-center gap-2 text-sm font-semibold text-ink">
                <span
                  class={cn(
                    'flex size-5 shrink-0 items-center justify-center rounded-full bg-control text-xs tabular-nums',
                    index() < now() && 'bg-success-bg text-success',
                    index() === now() && 'bg-accent text-button-accent-ink'
                  )}
                >
                  <Show when={index() < now()} fallback={index() + 1}>
                    <CheckIcon class="size-3" aria-hidden="true" />
                    <span class="sr-only">{t('livingProfile.levelDone')}</span>
                  </Show>
                </span>
                <span class="truncate">{levelLabel(level)}</span>
              </span>
              <span class="text-xs leading-4 text-ink-muted">
                {levelText(level)}
              </span>
            </li>
          )}
        </For>
      </ol>
      <p class="flex flex-wrap gap-x-1.5 text-sm text-ink-muted">
        <Show when={next()} fallback={t('livingProfile.lastLevel')}>
          {(level) => (
            <>
              <span>
                {t('livingProfile.nextLevel', { level: levelLabel(level()) })}
              </span>
              <Show when={props.understanding.factsToNext > 0}>
                <span class="font-medium text-ink">
                  {t('livingProfile.nextFacts', {
                    count: props.understanding.factsToNext,
                  })}
                </span>
              </Show>
              <Show when={props.understanding.hitsToNext > 0}>
                <span class="font-medium text-ink">
                  {t('livingProfile.nextHits', {
                    count: props.understanding.hitsToNext,
                  })}
                </span>
              </Show>
            </>
          )}
        </Show>
      </p>
    </section>
  );
}
