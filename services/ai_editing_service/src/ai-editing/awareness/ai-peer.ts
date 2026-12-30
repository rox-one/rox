/**
 * AI editors draw their Loro peer id at random from a reserved 2^40-wide block
 * (see `@rox-one/collaboration/collab/ai-peer`). The sync service records the
 * identity each peer edits as, so a peer id must never be reused by another
 * edit session: a reuse would re-attribute every earlier edit made under it.
 *
 * A human's peer id is random across all 2^64 values, so the chance one lands
 * in this block is 2^-24.
 */

export {
  AI_PEER_BASE,
  AI_PEER_COUNT,
  isAiPeer,
} from '@rox-one/collaboration/collab/ai-peer';
export { nextAiPeerId } from '@rox-one/lexical-core/ai-peer';
