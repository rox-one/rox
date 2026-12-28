import { defineDoc } from '@app/features/ui-gallery/types';
import { createSignal, Show } from 'solid-js';
import { Button } from './Button';
import { DrawnCheck } from './DrawnCheck';

// #region demo:just-done
function JustDoneDemo() {
  const [isDone, setIsDone] = createSignal(false);
  return (
    <div class="flex items-center gap-3 text-sm text-ink">
      <Button size="sm" onClick={() => setIsDone(!isDone())}>
        {isDone() ? 'Reopen' : 'Finish'}
      </Button>
      <Show when={isDone()} fallback={<span class="size-4" />}>
        <DrawnCheck justDone class="text-success" />
      </Show>
      <span>Send the report</span>
    </div>
  );
}
// #endregion

// #region demo:still
function StillDemo() {
  return (
    <div class="flex items-center gap-3 text-success">
      <DrawnCheck class="size-3" />
      <DrawnCheck />
      <DrawnCheck class="size-6" />
    </div>
  );
}
// #endregion

export default defineDoc({
  name: 'DrawnCheck',
  category: 'Feedback',
  description:
    'A check mark whose stroke is drawn once, in the Mercury theme, as what it marks is done. Elsewhere, and with reduced motion, it is simply there.',
  import: "import { DrawnCheck } from '@ui';",
  demos: [
    { id: 'just-done', title: 'Just done', render: JustDoneDemo },
    { id: 'still', title: 'Already done', render: StillDemo },
  ],
  guidelines: {
    do: [
      'Set justDone only for the event itself.',
      'Say in text or a label what is done: the mark is hidden from assistive technology.',
    ],
    dont: ['Draw the marks of rows that were done before they came on screen.'],
  },
});
