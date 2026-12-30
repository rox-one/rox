import { nextAiPeerId } from '@rox-one/lexical-core/ai-peer';
import { markdownToLoroSnapshot } from '@rox-one/lexical-core/markdown-loro-snapshot';
import { LoroDoc, type LoroMovableList } from 'loro-crdt';
import { describe, expect, it } from 'vitest';
import { agentWrittenNodeIds } from './agentWrittenNodes';

const MARKDOWN = '![a](https://pictures.example/a.png)';

type Stored = { type?: string; $?: { id?: string }; children?: Stored[] };

function imageIds(node: Stored): string[] {
  const own = node.type === 'image' && node.$?.id ? [node.$.id] : [];
  return [...own, ...(node.children ?? []).flatMap(imageIds)];
}

async function document(writtenByProgram: boolean) {
  const snapshot = await markdownToLoroSnapshot(MARKDOWN, undefined, {
    writtenByProgram,
  });
  if (!snapshot) throw new Error('no snapshot');
  const doc = new LoroDoc();
  doc.import(snapshot);
  const ids = imageIds((doc.toJSON() as { root: Stored }).root);
  expect(ids).toHaveLength(1);
  return { doc, id: ids[0] };
}

describe('agentWrittenNodeIds', () => {
  it('names the image an agent wrote', async () => {
    const { doc, id } = await document(true);
    expect(agentWrittenNodeIds(doc).has(id)).toBe(true);
  });

  it('names nothing a person wrote', async () => {
    const { doc } = await document(false);
    expect(agentWrittenNodeIds(doc).size).toBe(0);
  });

  it('leaves a person’s image alone when an agent edits elsewhere', async () => {
    const { doc, id } = await document(false);
    doc.setPeerId(nextAiPeerId());
    doc.getMap('root').set('format', 'center');
    doc.commit();
    expect(agentWrittenNodeIds(doc).has(id)).toBe(false);
  });

  it('still names an image deleted since', async () => {
    const { doc, id } = await document(true);
    doc.setPeerId('42');
    const blocks = doc.getMap('root').get('children') as LoroMovableList;
    blocks.delete(0, blocks.length);
    doc.commit();
    expect(imageIds((doc.toJSON() as { root: Stored }).root)).toEqual([]);
    expect(agentWrittenNodeIds(doc).has(id)).toBe(true);
  });
});
