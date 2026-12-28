import { t } from '@app/lib/i18n';
import { For, Show } from 'solid-js';
import type { CallCaption } from '../core/call-captions';

/**
 * The last things said, over the bottom of the stage. Clicks pass through to
 * the tiles. Screen readers may read it but don't announce it: they would
 * talk over the people in the call.
 */
export function CallCaptions(props: {
  captions: CallCaption[];
  speakerName: (identity: string) => string;
}) {
  return (
    <Show when={props.captions.length > 0}>
      <div
        role="log"
        aria-live="off"
        aria-label={t('calls.captions')}
        class="pointer-events-none absolute inset-x-0 bottom-2 z-30 flex justify-center px-2"
      >
        <div class="max-w-[min(40rem,100%)] rounded-lg bg-surface/90 px-3 py-2 text-sm text-ink">
          {/* Six whole lines: without gaps or padding, the cut never splits one. */}
          <div class="flex max-h-[6lh] flex-col justify-end overflow-hidden">
            <For each={props.captions}>
              {(caption) => (
                <p class="shrink-0 wrap-anywhere">
                  <span class="mr-1.5 font-medium text-ink-muted">
                    {props.speakerName(caption.speaker)}
                  </span>
                  {caption.text}
                </p>
              )}
            </For>
          </div>
        </div>
      </div>
    </Show>
  );
}
