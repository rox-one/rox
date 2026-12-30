import { isAiPeer } from '@rox-one/collaboration/collab/ai-peer';
import type { ContainerID, LoroDoc } from 'loro-crdt';

/** The node fields that say what an image, a video or an HTML block loads. */
const LOADED_FIELDS = new Set(['srcType', 'url', 'id', 'html']);

/**
 * The ids of nodes an agent ever pointed at something to load. Read from the
 * history rather than the current state, so nodes deleted since count too.
 */
export function agentWrittenNodeIds(doc: LoroDoc): Set<string> {
  const written = new Set<ContainerID>();
  const metadataOf = new Map<ContainerID, ContainerID>();
  const idOf = new Map<ContainerID, string>();
  const changes = [...doc.getAllChanges()];
  if (!changes.some(([peer]) => isAiPeer(BigInt(peer)))) return new Set();

  for (const [peer, peerChanges] of changes) {
    const byAgent = isAiPeer(BigInt(peer));
    for (const change of peerChanges) {
      for (const { ops } of doc.exportJsonInIdSpan(change)) {
        for (const { container, content } of ops) {
          if (!container.endsWith(':Map')) continue;
          if (content.type !== 'insert' || !('key' in content)) continue;
          const { key, value } = content;
          if (key === '$' && typeof value === 'string') {
            // A child container is written as its id behind a marker.
            metadataOf.set(
              container,
              value.replace(/^\p{Extended_Pictographic}:/u, '') as ContainerID
            );
          }
          if (key === 'id' && typeof value === 'string') {
            idOf.set(container, value);
          }
          if (byAgent && LOADED_FIELDS.has(key)) written.add(container);
        }
      }
    }
  }

  const ids = new Set<string>();
  for (const container of written) {
    const metadata = metadataOf.get(container);
    const id = metadata && idOf.get(metadata);
    if (id) ids.add(id);
  }
  return ids;
}
