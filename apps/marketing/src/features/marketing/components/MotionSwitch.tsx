import Pause from '@icon/system/regular/pause.svg';
import Play from '@icon/system/regular/play.svg';
import { Show } from 'solid-js';
import { scenesMoving, setScenesMoving } from './scenes/motion';

/** Stops and starts every scene of the page. */
export function MotionSwitch() {
  return (
    <button
      type="button"
      class="rx-pause"
      onClick={() => setScenesMoving(!scenesMoving())}
    >
      <Show
        when={scenesMoving()}
        fallback={<Play width="13" height="13" aria-hidden="true" />}
      >
        <Pause width="13" height="13" aria-hidden="true" />
      </Show>
      {scenesMoving() ? 'Остановить движение' : 'Включить движение'}
    </button>
  );
}
