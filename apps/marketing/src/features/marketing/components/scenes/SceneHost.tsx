import { SceneDeck } from './SceneDeck';
import type { SceneId } from './scene-ids';

/** Product pages play just their featured example. */
export function SceneHost(props: { id: SceneId }) {
  return <SceneDeck id={props.id} single />;
}
