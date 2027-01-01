import { For } from 'solid-js';
import { FactRow } from '../../components/fact-row';
import type { ProfileFact } from '../../core/profile';
import type { ProfileScreen } from '../../primitives/profile-screen';

/** Facts as rows; guesses can be judged right there. */
export function FactList(props: {
  screen: ProfileScreen;
  facts: readonly ProfileFact[];
  showArea?: boolean;
}) {
  return (
    <ul class="flex flex-col">
      <For each={props.facts}>
        {(fact) => (
          <FactRow
            fact={fact}
            showArea={props.showArea}
            saving={props.screen.isSaving(fact.id)}
            onOpen={() => props.screen.open({ kind: 'fact', id: fact.id })}
            onConfirm={() => props.screen.changes.confirm.run({ id: fact.id })}
            onForget={() => props.screen.changes.forget.run({ id: fact.id })}
          />
        )}
      </For>
    </ul>
  );
}
