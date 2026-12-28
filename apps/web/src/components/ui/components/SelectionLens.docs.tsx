import { defineDoc } from '@app/features/ui-gallery/types';
import { createSignal, For } from 'solid-js';
import { SelectionLens } from './SelectionLens';

const SECTIONS = ['Inbox', 'Waiting', 'Done'];

// #region demo:group
function GroupDemo() {
  const [chosen, setChosen] = createSignal(SECTIONS[0]);
  return (
    <div
      role="tablist"
      aria-label="Sections"
      data-lens-group
      class="relative flex w-fit gap-1 rounded-control bg-inset p-1"
    >
      <SelectionLens />
      <For each={SECTIONS}>
        {(section) => (
          <button
            type="button"
            role="tab"
            aria-selected={chosen() === section}
            class="rounded-segment px-3 py-1 text-sm text-ink aria-selected:bg-control"
            onClick={() => setChosen(section)}
          >
            {section}
          </button>
        )}
      </For>
    </div>
  );
}
// #endregion

export default defineDoc({
  name: 'SelectionLens',
  category: 'Navigation',
  description:
    'The backing of the chosen option in a group. It travels to the next choice after a pointer press, with a richer motion in the Mercury theme. The app navigation shows it only in Mercury.',
  import: "import { SelectionLens } from '@ui';",
  demos: [{ id: 'group', title: 'In a group', render: GroupDemo }],
  guidelines: {
    do: [
      'Put it first in a positioned group marked data-lens-group.',
      'Mark the choice with aria-selected, data-checked, or data-active; the lens follows that attribute.',
      'Give the chosen option a backing of its own; it shows where the lens does not.',
    ],
    dont: [
      'Add it to Tabs or TabSelector, which bring their own.',
      'Move it from the code that changes the choice.',
    ],
  },
});
