// @vitest-environment jsdom
import { LoroManager } from '@rox-one/collaboration/collab/manager';
import {
  $getId,
  $isImageNode,
  $setId,
  type ImageNode,
  SupportedNodeTypes,
} from '@rox-one/lexical-core';
import { nextAiPeerId } from '@rox-one/lexical-core/ai-peer';
import { MARKDOWN_LORO_SCHEMA } from '@rox-one/lexical-core/markdown-loro-schema';
import { markdownToLoroSnapshot } from '@rox-one/lexical-core/markdown-loro-snapshot';
import {
  $getRoot,
  createEditor,
  type LexicalEditor,
  type LexicalNode,
  type SerializedEditorState,
} from 'lexical';
import type { LoroDoc, LoroMap } from 'loro-crdt';
import { describe, expect, it } from 'vitest';
import { $isWrittenByAgent } from './agent-content';

const PICTURE = 'https://pictures.example/a.png';
const OTHER = 'https://pictures.example/b.png';

/** An editor and its shared document, both holding `snapshot`. */
async function open(snapshot: Uint8Array | undefined) {
  if (!snapshot) throw new Error('no snapshot');
  const manager = new LoroManager(MARKDOWN_LORO_SCHEMA, { documentId: 'doc' });
  const initialized = await manager.initializeFromSnapshot(snapshot);
  if (initialized.isErr()) throw new Error('snapshot not loaded');
  const editor = createEditor({
    nodes: [...SupportedNodeTypes],
    onError: (error) => {
      throw error;
    },
  });
  const state = manager.doc.toJSON() as SerializedEditorState;
  editor.setEditorState(editor.parseEditorState(JSON.stringify(state)));
  return { manager, editor };
}

function $image(node: LexicalNode = $getRoot()): ImageNode | undefined {
  if ($isImageNode(node)) return node;
  const children = (
    node as { getChildren?: () => LexicalNode[] }
  ).getChildren?.();
  for (const child of children ?? []) {
    const image = $image(child);
    if (image) return image;
  }
  return undefined;
}

function imageIsAgents(
  manager: LoroManager,
  editor: LexicalEditor,
  url: string
) {
  return editor.getEditorState().read(() => {
    const image = $image();
    if (!image || !$getId(image)) throw new Error('no image with an id');
    return $isWrittenByAgent(manager, image, { srcType: 'url', url });
  });
}

/** Point the document's only image at `url`, as `peer`. */
function setImageUrl(doc: LoroDoc, url: string, peer: `${number}` | bigint) {
  doc.setPeerId(peer);
  const find = (node: LoroMap): LoroMap | undefined => {
    if (node.get('type') === 'image') return node;
    const children = node.get('children') as
      | { toArray(): LoroMap[] }
      | undefined;
    for (const child of children?.toArray() ?? []) {
      const image = find(child);
      if (image) return image;
    }
    return undefined;
  };
  const image = find(doc.getMap('root'));
  if (!image) throw new Error('no image');
  image.set('url', url);
  doc.commit();
}

const agents = () =>
  markdownToLoroSnapshot(`![a](${PICTURE})`, undefined, {
    writtenByProgram: true,
  });
const persons = () => markdownToLoroSnapshot(`![a](${PICTURE})`);

describe('$isWrittenByAgent', () => {
  it('tells the document an agent created from a person’s', async () => {
    const agent = await open(await agents());
    const person = await open(await persons());
    expect(imageIsAgents(agent.manager, agent.editor, PICTURE)).toBe(true);
    expect(imageIsAgents(person.manager, person.editor, PICTURE)).toBe(false);
  });

  it('goes by who set the address last', async () => {
    const byAgent = await open(await persons());
    setImageUrl(byAgent.manager.doc, OTHER, nextAiPeerId());
    expect(imageIsAgents(byAgent.manager, byAgent.editor, OTHER)).toBe(true);

    const agentsImage = await open(await agents());
    setImageUrl(agentsImage.manager.doc, OTHER, '42');
    // The agent still wrote the kind of the image, so it keeps waiting.
    expect(imageIsAgents(agentsImage.manager, agentsImage.editor, OTHER)).toBe(
      true
    );
  });

  it('takes a value the document does not hold yet for the viewer’s own', async () => {
    const { manager, editor } = await open(await agents());
    const own = editor.getEditorState().read(() => {
      const image = $image();
      return image && $isWrittenByAgent(manager, image, { url: OTHER });
    });
    expect(own).toBe(false);
  });

  it('takes a node the document does not hold yet for the viewer’s own', async () => {
    const { manager, editor } = await open(await agents());
    editor.update(
      () => {
        const image = $image();
        if (image) $setId(image, 'not-sent-yet');
      },
      { discrete: true }
    );
    expect(imageIsAgents(manager, editor, PICTURE)).toBe(false);
  });
});
