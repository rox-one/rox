import { t } from '@app/lib/i18n';
import { ToggleSwitch } from '@ui';
import { For, Show } from 'solid-js';
import type { ProfileSource } from '../core/route';
import { sourceLabel, sourceText } from './labels';
import { SourceIcon } from './source-icon';

/** Sources with what exactly is read from each, and a switch. */
export function SourceSwitches(props: {
  sources: readonly ProfileSource[];
  isOn: (source: ProfileSource) => boolean;
  /** How many facts came from a source, where that is known. */
  factsOf?: (source: ProfileSource) => number;
  disabled?: boolean;
  onChange: (source: ProfileSource, on: boolean) => void;
}) {
  return (
    <ul class="flex flex-col">
      <For each={props.sources}>
        {(source) => (
          <li class="flex min-h-11 items-center gap-3 border-b border-edge-muted py-2.5 last:border-b-0">
            <SourceIcon
              source={source}
              class="size-5 shrink-0 text-ink-muted"
            />
            <div class="flex min-w-0 flex-1 flex-col">
              <span class="text-sm font-medium text-ink">
                {sourceLabel(source)}
              </span>
              <span class="text-xs leading-4 text-ink-muted">
                {sourceText(source)}
              </span>
            </div>
            <Show when={props.factsOf}>
              {(factsOf) => (
                <span class="hidden text-xs text-ink-muted @lg:inline">
                  {t('livingProfile.factsCount', { count: factsOf()(source) })}
                </span>
              )}
            </Show>
            <ToggleSwitch
              size="md"
              label={sourceLabel(source)}
              labelClass="sr-only"
              checked={props.isOn(source)}
              disabled={props.disabled}
              onChange={(on) => props.onChange(source, on)}
            />
          </li>
        )}
      </For>
    </ul>
  );
}
