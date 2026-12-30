import { describeUserAgent } from '@app/features/settings/rox-account/session-display';
import { Show } from 'solid-js';
import { MatchCode } from './match-code';

/** What the signed-in device shows about this one: its name and the number. */
export function ThisDeviceCode(props: { value: string }) {
  return (
    <div class="flex flex-col gap-2">
      <Show when={describeUserAgent(navigator.userAgent)}>
        {(name) => <p class="text-center text-base text-ink">{name()}</p>}
      </Show>
      <MatchCode value={props.value} />
    </div>
  );
}
