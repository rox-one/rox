/** Room text streams the transcription agent sends, one per piece of speech. */
export const CALL_CAPTION_TOPIC = 'lk.transcription';
/** Stream attribute shared by every version of the same piece of speech. */
export const CALL_CAPTION_SEGMENT_ATTRIBUTE = 'lk.segment_id';

/** A half-minute phrase fits; more than this is not a caption. */
export const CALL_CAPTION_MAX_LENGTH = 1000;
export const CALL_CAPTION_MAX_LINES = 3;

export type CallCaption = {
  /** The speech segment, so a later version replaces an earlier one. */
  id: string;
  /** Room identity of the participant who spoke. */
  speaker: string;
  text: string;
  /** Arrival order of this version. */
  order: number;
};

/** How long a caption stays: long enough to read it, never for long. */
export function callCaptionLifetimeMs(text: string): number {
  return Math.min(5000 + text.length * 50, 20_000);
}

/** Read a stream's text up to the cap, then stop reading it. */
export async function readCallCaption(
  chunks: AsyncIterable<string>
): Promise<string> {
  let text = '';
  for await (const chunk of chunks) {
    text += chunk;
    if (text.length >= CALL_CAPTION_MAX_LENGTH) break;
  }
  return text.slice(0, CALL_CAPTION_MAX_LENGTH).trim();
}

/**
 * The captions with `next` added, or replacing its own earlier version in
 * place. Keeps only the newest lines.
 */
export function withCallCaption(
  captions: CallCaption[],
  next: CallCaption
): CallCaption[] {
  const index = captions.findIndex((caption) => caption.id === next.id);
  if (index < 0) return [...captions, next].slice(-CALL_CAPTION_MAX_LINES);
  if (captions[index].order > next.order) return captions;
  return captions.with(index, next);
}
