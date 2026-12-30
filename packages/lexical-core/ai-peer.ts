/**
 * Loro peer ids for content a program writes. They are drawn at random from the
 * block `@rox-one/collaboration/collab/ai-peer` recognizes, so a reader can
 * tell an agent's insert from a person's by the peer that wrote it.
 *
 * This package cannot depend on `@rox-one/collaboration`, so the base is
 * repeated here. A test in `services/ai_editing_service` keeps them equal.
 */
const AI_PEER_BASE = 0xa1a1_a100_0000_0000n;

/** A fresh AI peer id. Uniform over the 2^40 block, so two writers sharing one
 *  is vanishingly unlikely. */
export function nextAiPeerId(): bigint {
  const [high, low] = crypto.getRandomValues(new Uint32Array(2));
  const offset = (BigInt(high & 0xff) << 32n) | BigInt(low);
  return AI_PEER_BASE + offset;
}
