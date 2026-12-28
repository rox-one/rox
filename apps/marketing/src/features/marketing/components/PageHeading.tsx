import { For } from 'solid-js';

/** A heading in words, so that they can move one after another. */
export function Words(props: { text: string }) {
  return (
    <For each={props.text.split(' ')}>
      {(word, index) => (
        <>
          {index() > 0 && ' '}
          <span class="rx-word" style={{ '--i': index() }}>
            {word}
          </span>
        </>
      )}
    </For>
  );
}

/** The heading of a page. Its words settle into place one after another. */
export function PageHeading(props: { text: string }) {
  return (
    <h1>
      <Words text={props.text} />
    </h1>
  );
}
