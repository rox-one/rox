import { isAiPeer } from '@rox-one/collaboration/collab/ai-peer';
import type { LoroManager } from '@rox-one/collaboration/collab/manager';
import { $getId } from '@rox-one/lexical-core';
import type { LexicalNode } from 'lexical';
import { LoroMap } from 'loro-crdt';
import { $findLoroContainerForLexicalNode } from './mapping';

/**
 * Whether an agent wrote any of the `fields` this node shows, read from the
 * peer that last set each of them. A value the shared document doesn't hold
 * yet is this viewer's own edit on its way there.
 */
export function $isWrittenByAgent(
  loroManager: LoroManager,
  node: LexicalNode,
  fields: Readonly<Record<string, unknown>>
): boolean {
  const id = $getId(node);
  if (!id) return false;
  // Rendering can come before the editor's own id mapping is filled in.
  const containerId = $findLoroContainerForLexicalNode(loroManager, node, {
    idToNodeKeyMap: new Map([[id, node.getKey()]]),
    nodeKeyToIdMap: new Map([[node.getKey(), id]]),
  });
  if (!containerId) return false;
  const container = loroManager.getContainerById(containerId);
  if (container.isErr() || !(container.value instanceof LoroMap)) return false;
  const map = container.value;
  return Object.entries(fields).some(([key, value]) => {
    if (map.get(key) !== value) return false;
    const peer = map.getLastEditor(key);
    return peer !== undefined && isAiPeer(BigInt(peer));
  });
}
