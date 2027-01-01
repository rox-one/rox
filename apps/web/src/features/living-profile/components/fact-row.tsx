import { t } from '@app/lib/i18n';
import CheckIcon from '@icon/system/regular/check.svg';
import XIcon from '@icon/system/regular/x.svg';
import { Badge, Button } from '@ui';
import { For, Show } from 'solid-js';
import type { ProfileFact } from '../core/profile';
import { AreaName } from './area-name';
import { shortDate, sourceLabel, topicLabel } from './labels';
import { SourceIcon } from './source-icon';

/** One thing known: what, how sure, from where; a guess can be judged here. */
export function FactRow(props: {
  fact: ProfileFact;
  saving: boolean;
  /** Where facts of several areas stand together. */
  showArea?: boolean;
  onOpen: () => void;
  onConfirm: () => void;
  onForget: () => void;
}) {
  return (
    <li class="flex flex-col gap-2 border-b border-edge-muted py-3 last:border-b-0 @lg:flex-row @lg:items-start @lg:gap-4">
      <div class="flex min-w-0 flex-1 flex-col gap-1">
        <button
          type="button"
          class="rounded text-left text-sm font-medium text-ink outline-none wrap-anywhere not-touch:hover:underline keyboard:focus-visible:ring-2 keyboard:focus-visible:ring-edge-focus"
          onClick={() => props.onOpen()}
        >
          {props.fact.text}
        </button>
        <p class="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs leading-5 text-ink-muted">
          <Show when={props.showArea}>
            <AreaName area={props.fact.area} />
          </Show>
          <span>{topicLabel(props.fact.topic)}</span>
          <Show when={props.fact.status === 'guess'}>
            <span class="tabular-nums">
              {t('livingProfile.confidence', {
                percent: props.fact.confidence,
              })}
            </span>
          </Show>
          <span>
            {t('livingProfile.supportedAt', {
              date: shortDate(props.fact.supportedAt),
            })}
          </span>
          <span class="inline-flex items-center gap-1">
            <For each={props.fact.sources}>
              {(source) => (
                <>
                  <SourceIcon
                    source={source}
                    class="size-3.5 shrink-0 text-ink-muted"
                  />
                  <span class="sr-only">{sourceLabel(source)}</span>
                </>
              )}
            </For>
          </span>
        </p>
      </div>
      <Show
        when={props.fact.status === 'guess'}
        fallback={
          <Badge variant="success" size="xs" class="self-start">
            {t('livingProfile.agreed')}
          </Badge>
        }
      >
        <div class="flex shrink-0 gap-2">
          <Button
            variant="secondary"
            size="sm"
            class="touch:h-11"
            disabled={props.saving}
            onClick={() => props.onConfirm()}
          >
            <CheckIcon class="size-3.5" aria-hidden="true" />
            {t('livingProfile.right')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            class="touch:h-11"
            disabled={props.saving}
            onClick={() => props.onForget()}
          >
            <XIcon class="size-3.5" aria-hidden="true" />
            {t('livingProfile.wrong')}
          </Button>
        </div>
      </Show>
    </li>
  );
}
