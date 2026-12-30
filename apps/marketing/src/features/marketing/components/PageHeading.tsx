import { For } from 'solid-js';

/** A heading in words, so that they can move one after another. */
export function Words(props: { text: string }) {
  return (
    <For each={props.text.split(' ')}>
      {(word, index) => (
        <>
          {index() > 0 && ' '}
          <span class="rx-word">{word}</span>
        </>
      )}
    </For>
  );
}

/** The heading is visible from the first paint. */
export function PageHeading(props: { text: string }) {
  return <h1>{props.text}</h1>;
}
