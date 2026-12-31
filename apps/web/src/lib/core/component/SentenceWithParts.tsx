import { createMemo, For, type JSX } from 'solid-js';

const MARK = '\u0001';

/**
 * A sentence from the catalog that holds components, such as a link to a file.
 * `text` builds the sentence and puts a part where `slot` names it, so a
 * translation can place the parts in any order:
 *
 * `<SentenceWithParts
 *   text={(slot) => t('x.moved', { item: slot('item') })}
 *   parts={{ item: () => <ItemPreview … /> }}
 * />`
 */
export function SentenceWithParts<Name extends string>(props: {
  text: (slot: (name: Name) => string) => string;
  parts: Record<Name, () => JSX.Element>;
}) {
  // Between a pair of marks stands the name of a part.
  const pieces = createMemo(() =>
    props.text((name) => `${MARK}${name}${MARK}`).split(MARK)
  );
  return (
    <For each={pieces()}>
      {(piece, index) =>
        index() % 2 === 1 ? props.parts[piece as Name]() : piece
      }
    </For>
  );
}
