import { createMemo, For } from 'solid-js';

const MARK = '\u0001';

/**
 * A sentence from the catalog with some of its values in the ink colour.
 * `text` builds the sentence and passes each emphasized value through
 * `emphasize`, so a translation can place it anywhere:
 *
 * `<EmphasizedText text={(em) => t('x.joined', { team: em(name()) })} />`
 */
export function EmphasizedText(props: {
  text: (emphasize: (value: string) => string) => string;
}) {
  // Between a pair of marks stands an emphasized value.
  const pieces = createMemo(() =>
    props.text((value) => `${MARK}${value}${MARK}`).split(MARK)
  );
  return (
    <For each={pieces()}>
      {(piece, index) =>
        index() % 2 === 1 ? <span class="text-ink">{piece}</span> : piece
      }
    </For>
  );
}
