import { makePersistedState } from '@app/lib/persistence';
import { beginInteraction } from '@app/observability/flow';
import { fireAndForget } from '@core/util/fireAndForget';
import {
  type Accessor,
  createEffect,
  createSignal,
  on,
  onCleanup,
} from 'solid-js';
import { z } from 'zod';
import {
  CALL_CAPTION_SEGMENT_ATTRIBUTE,
  CALL_CAPTION_TOPIC,
  type CallCaption,
  callCaptionLifetimeMs,
  readCallCaption,
  withCallCaption,
} from '../core/call-captions';

const STORAGE_KEY = 'call.captions';
const savedChoiceSchema = z.enum(['on', 'off']);

/** The part of a LiveKit text stream a caption reads. */
export type CaptionStream = AsyncIterable<string> & {
  readonly info: { id: string; attributes?: Record<string, string> };
};
type CaptionStreamHandler = (
  stream: CaptionStream,
  sender: { identity: string }
) => void;

/** The part of the RTC room captions follow: its text streams. */
export type CaptionRoom = {
  registerTextStreamHandler(topic: string, handler: CaptionStreamHandler): void;
  unregisterTextStreamHandler(topic: string): void;
};

/**
 * What is being said in the call, as the transcription agent writes it down,
 * and whether this device shows it.
 *
 * A room takes one handler per topic, so create this once per room, not in a
 * view that may mount twice. The text is never logged or stored here.
 */
export function createCallCaptions(
  room: Accessor<CaptionRoom | null | undefined>
) {
  const [captions, setCaptions] = createSignal<CallCaption[]>([]);
  const [enabled, setEnabled] = makePersistedState(createSignal(true), {
    storages: {
      restore: () => {
        const saved = savedChoiceSchema.safeParse(
          localStorage.getItem(STORAGE_KEY)
        );
        return saved.success ? saved.data === 'on' : undefined;
      },
      write: (value) => localStorage.setItem(STORAGE_KEY, value ? 'on' : 'off'),
    },
  });

  createEffect(
    on(room, (active) => {
      if (!active) return;
      const timers = new Map<string, ReturnType<typeof setTimeout>>();
      let order = 0;
      let left = false;

      const show = (caption: CallCaption) => {
        setCaptions((current) => withCallCaption(current, caption));
        clearTimeout(timers.get(caption.id));
        timers.set(
          caption.id,
          setTimeout(() => {
            timers.delete(caption.id);
            setCaptions((current) =>
              current.filter((item) => item.id !== caption.id)
            );
          }, callCaptionLifetimeMs(caption.text))
        );
      };

      const readAndShow = async (
        stream: CaptionStream,
        speaker: string,
        version: number
      ) => {
        const text = await readCallCaption(stream);
        if (left || !text) return;
        const id =
          stream.info.attributes?.[CALL_CAPTION_SEGMENT_ATTRIBUTE] ??
          stream.info.id;
        show({ id, speaker, text, order: version });
      };
      const receive: CaptionStreamHandler = (stream, { identity }) =>
        fireAndForget(readAndShow(stream, identity, ++order), 'call-captions');

      active.registerTextStreamHandler(CALL_CAPTION_TOPIC, receive);
      onCleanup(() => {
        left = true;
        active.unregisterTextStreamHandler(CALL_CAPTION_TOPIC);
        for (const timer of timers.values()) clearTimeout(timer);
        setCaptions([]);
      });
    })
  );

  return {
    captions,
    enabled,
    setEnabled: (value: boolean) => {
      const interaction = beginInteraction('call.captions.toggle');
      try {
        setEnabled(value);
      } finally {
        interaction.end();
      }
    },
  };
}
