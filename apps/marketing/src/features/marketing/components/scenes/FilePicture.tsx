import { For } from 'solid-js';

export type FileKind = 'pdf' | 'text' | 'image' | 'sheet';

const PARTS: Record<FileKind, number> = {
  pdf: 6,
  text: 7,
  image: 3,
  sheet: 16,
};

/** What a file holds, drawn small: a page, a photo or a table. */
export function FilePicture(props: { kind: FileKind }) {
  return (
    <div class="rs-file-picture" data-kind={props.kind} aria-hidden="true">
      <For each={Array.from({ length: PARTS[props.kind] })}>{() => <i />}</For>
    </div>
  );
}
