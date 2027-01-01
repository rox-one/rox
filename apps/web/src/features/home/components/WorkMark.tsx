import { connectionIcon } from '@app/features/work-connections/components/connection-identity';
import type { WorkConnectionId } from '@app/features/work-connections/core/work';
import RobotIcon from '@icon/system/regular/robot.svg';
import { Show } from 'solid-js';

/** The mark of the place work comes from; Rox's own agents have a robot. */
export function WorkMark(props: { connectionId?: WorkConnectionId }) {
  return (
    <span aria-hidden="true" class="shrink-0 text-ink [&_svg]:size-4">
      <Show when={props.connectionId} fallback={<RobotIcon />}>
        {(id) => connectionIcon(id())}
      </Show>
    </span>
  );
}
