import Arrow from '@icon/system/regular/arrow-up-right.svg';
import { Show } from 'solid-js';
import type { Module, ModuleId } from '../core/modules';
import { SiteIcon } from './SiteIcon';
import type { Contract } from './scenes/contract';
import { SceneDeck } from './scenes/SceneDeck';

/** A part of Rox: its name, one sentence and scenes that can be tried. The
    card leads to the page of the part; the scenes keep their own presses. */
export function ModuleTile(props: {
  module: Module & { id: ModuleId };
  contract: Contract;
}) {
  return (
    <article class="rx-tile" data-kind={props.module.id}>
      <div class="rx-tile-head">
        <h3>
          <SiteIcon name={props.module.icon} />
          <a href={props.module.href}>
            {props.module.title}{' '}
            <span>
              {props.module.aside}
              <Show when={props.module.strong}>
                {' '}
                <b>{props.module.strong}</b>
              </Show>
            </span>
          </a>
        </h3>
        <Arrow
          class="rx-tile-arrow"
          width="16"
          height="16"
          aria-hidden="true"
        />
        <p>{props.module.text}</p>
      </div>
      <SceneDeck id={props.module.id} contract={props.contract} />
    </article>
  );
}
