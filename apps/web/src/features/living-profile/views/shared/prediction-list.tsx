import { For } from 'solid-js';
import { PredictionRow } from '../../components/prediction-row';
import type { ProfilePrediction } from '../../core/profile';
import type { ProfileScreen } from '../../primitives/profile-screen';

export function PredictionList(props: {
  screen: ProfileScreen;
  predictions: readonly ProfilePrediction[];
  /** On the fact's own screen there is nowhere further to go. */
  onFact?: boolean;
}) {
  return (
    <ul class="flex flex-col">
      <For each={props.predictions}>
        {(prediction) => (
          <PredictionRow
            prediction={prediction}
            saving={props.screen.isSaving(prediction.id)}
            onOpen={
              props.onFact
                ? undefined
                : () =>
                    props.screen.open({ kind: 'fact', id: prediction.factId })
            }
            onExplain={(explanation) =>
              props.screen.changes.explain.run({
                id: prediction.id,
                explanation,
              })
            }
          />
        )}
      </For>
    </ul>
  );
}
