import type { Contract } from './contract';
import { SceneDeck } from './SceneDeck';
import type { SceneId } from './scene-ids';

/** Product pages play just their featured example. */
export function SceneHost(props: { id: SceneId; contract?: Contract }) {
  return <SceneDeck id={props.id} single contract={props.contract} />;
}
