import {
  $convertFromMarkdownString,
  type Transformer,
} from '@lexical/markdown';
import {
  $getRoot,
  $isElementNode,
  createEditor,
  type LexicalNode,
} from 'lexical';
import { describe, expect, it } from 'vitest';
import cases from '../../../crates/ai/routines/scheduled_action/core/src/initiative/proposals/inert/fixtures/inert.json';
import { SupportedNodeTypes } from '../node-list';
import {
  ALL_TRANSFORMERS,
  EXTERNAL_TRANSFORMERS,
  INTERNAL_TRANSFORMERS,
} from '../transformers';

// What a bot proposes on its own is made inert on the server, because the chat
// fetches pictures, videos and the preview of every link as soon as it draws a
// message. The Rust test of the same file checks `inert` against `text`.

/** Nodes that fetch nothing, or only Rox's own items by their id. */
const HARMLESS = new Set([
  'root',
  'paragraph',
  'text',
  'linebreak',
  'unlinked-text',
  'list',
  'listitem',
  'heading',
  'quote',
  'document-mention',
  'agent-session-mention',
  'date-mention',
  'unknown-mention',
]);

function read(markdown: string, transformers: Transformer[]) {
  const editor = createEditor({
    nodes: SupportedNodeTypes,
    onError(error) {
      throw error;
    },
  });
  editor.update(() => $convertFromMarkdownString(markdown, transformers), {
    discrete: true,
  });
  return editor.getEditorState().read(() => {
    const types = (node: LexicalNode): string[] => [
      node.getType(),
      ...($isElementNode(node) ? node.getChildren().flatMap(types) : []),
    ];
    return { types: types($getRoot()), shown: $getRoot().getTextContent() };
  });
}

const others = (types: string[]) => types.filter((type) => !HARMLESS.has(type));

describe.each([
  ['all', ALL_TRANSFORMERS],
  ['internal', INTERNAL_TRANSFORMERS],
  ['external', EXTERNAL_TRANSFORMERS],
])('a proposal read with the %s format', (_, transformers) => {
  it.each(cases)('loads nothing by itself: $name', ({ inert }) => {
    expect(others(read(inert, transformers).types)).toEqual([]);
  });
});

it('shows an address as it was written, without the escapes', () => {
  const { inert } = cases.find(({ name }) => name === 'a bare address')!;
  expect(read(inert, ALL_TRANSFORMERS).shown).toBe(
    'See https://a.example/?q=secret and HTTP://a.example'
  );
});

it('keeps the items and the formatting', () => {
  const typesOf = (name: string) =>
    read(cases.find((one) => one.name === name)!.inert, ALL_TRANSFORMERS).types;
  expect(typesOf('an item')).toContain('document-mention');
  expect(typesOf('a session and a date')).toEqual(
    expect.arrayContaining(['agent-session-mention', 'date-mention'])
  );
  expect(typesOf('prose')).toContain('list');
});

// Without this the first test could pass because nothing is recognized.
it.each([
  'a picture',
  'a picture behind two marks',
  'the picture tag',
  'the inline picture tag',
  'the video tag',
  'the HTML tag',
  'a link that is a video',
  'a link',
  'a bare address',
  'an address without a scheme',
])('the chat would load from the text as the bot wrote it: %s', (name) => {
  const { text } = cases.find((one) => one.name === name)!;
  expect(others(read(text, ALL_TRANSFORMERS).types)).not.toEqual([]);
});
