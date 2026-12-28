import Arrow from '@icon/system/regular/arrow-up-right.svg';
import type { MODULES } from '../core/modules';
import { SiteIcon } from './SiteIcon';
import { SceneHost } from './scenes/SceneHost';

/** A part of Rox: its name, one sentence and a scene that can be tried. The
    card leads to the page of the part; the scene keeps its own presses. */
export function ModuleTile(props: { module: (typeof MODULES)[number] }) {
  return (
    <article class="rx-tile" data-kind={props.module.id}>
      <div class="rx-tile-head">
        <h3>
          <SiteIcon name={props.module.icon} />
          <a href={props.module.href}>{props.module.title}</a>
        </h3>
        <Arrow
          class="rx-tile-arrow"
          width="16"
          height="16"
          aria-hidden="true"
        />
        <p>{props.module.text}</p>
      </div>
      <SceneHost id={props.module.id} />
    </article>
  );
}
