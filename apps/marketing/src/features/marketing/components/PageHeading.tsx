import { For } from 'solid-js';

/** The heading of a page. Its words settle into place one after another. */
export function PageHeading(props: { text: string }) {
  return (
    <h1>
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
    </h1>
  );
}
