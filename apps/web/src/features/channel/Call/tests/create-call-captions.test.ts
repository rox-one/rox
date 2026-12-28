/**
 * @vitest-environment jsdom
 */

import { createRoot, createSignal } from 'solid-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CALL_CAPTION_MAX_LENGTH,
  callCaptionLifetimeMs,
} from '../core/call-captions';
import {
  type CaptionRoom,
  type CaptionStream,
  createCallCaptions,
} from '../primitives/create-call-captions';

type Version = { segment?: string; speaker?: string; chunks: string[] };

function createRoom() {
  const handlers = new Map<
    string,
    Parameters<CaptionRoom['registerTextStreamHandler']>[1]
  >();
  let streams = 0;
  const room: CaptionRoom = {
    // The real room refuses a second handler for a topic.
    registerTextStreamHandler: (topic, handler) => {
      if (handlers.has(topic)) throw new Error(`${topic} is already handled`);
      handlers.set(topic, handler);
    },
    unregisterTextStreamHandler: (topic) => {
      handlers.delete(topic);
    },
  };
  const send = ({ segment, speaker = 'sam', chunks }: Version) => {
    const stream: CaptionStream = {
      info: {
        id: `stream-${++streams}`,
        attributes: segment ? { 'lk.segment_id': segment } : {},
      },
      async *[Symbol.asyncIterator]() {
        yield* chunks;
      },
    };
    handlers.get('lk.transcription')?.(stream, { identity: speaker });
  };
  return { room, send, handled: () => handlers.size };
}

function start(initial: CaptionRoom | null) {
  return createRoot((dispose) => {
    const [room, setRoom] = createSignal(initial);
    return { ...createCallCaptions(room), setRoom, dispose };
  });
}

const settle = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
});
afterEach(() => vi.useRealTimers());

describe('createCallCaptions', () => {
  it('replaces a segment with its later version and joins chunks', async () => {
    const { room, send } = createRoom();
    const call = start(room);
    send({ segment: 'one', chunks: ['Hel', 'lo'] });
    await settle();
    send({ segment: 'two', speaker: 'kim', chunks: ['Hi'] });
    await settle();
    send({ segment: 'one', chunks: ['Hello there'] });
    await settle();
    expect(call.captions().map(({ speaker, text }) => [speaker, text])).toEqual(
      [
        ['sam', 'Hello there'],
        ['kim', 'Hi'],
      ]
    );
    call.dispose();
  });

  it('keeps the three newest lines and lets each expire', async () => {
    const { room, send } = createRoom();
    const call = start(room);
    for (const text of ['1', '2', '3', '4']) {
      send({ segment: text, chunks: [text] });
      await settle();
    }
    expect(call.captions().map(({ text }) => text)).toEqual(['2', '3', '4']);
    await vi.advanceTimersByTimeAsync(callCaptionLifetimeMs('4'));
    expect(call.captions()).toEqual([]);
    call.dispose();
  });

  it('skips empty text and cuts text that is too long', async () => {
    const { room, send } = createRoom();
    const call = start(room);
    send({ chunks: ['  '] });
    send({ chunks: ['a'.repeat(CALL_CAPTION_MAX_LENGTH), 'more'] });
    await settle();
    expect(call.captions().map(({ text }) => text.length)).toEqual([
      CALL_CAPTION_MAX_LENGTH,
    ]);
    call.dispose();
  });

  it('forgets the call it left, including text still arriving', async () => {
    const first = createRoom();
    const second = createRoom();
    const call = start(first.room);
    first.send({ chunks: ['shown'] });
    await settle();
    first.send({ chunks: ['late'] });
    call.setRoom(second.room);
    await settle();
    expect(call.captions()).toEqual([]);
    expect(first.handled()).toBe(0);
    expect(second.handled()).toBe(1);
    call.dispose();
    expect(second.handled()).toBe(0);
  });

  it('remembers that captions were turned off', () => {
    const call = start(null);
    expect(call.enabled()).toBe(true);
    call.setEnabled(false);
    call.dispose();
    const next = start(null);
    expect(next.enabled()).toBe(false);
    next.dispose();
  });
});
