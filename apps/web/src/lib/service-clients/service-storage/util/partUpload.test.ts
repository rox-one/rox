import type { ResultError } from '@core/util/result';
import type { PartUploadAnswer } from '@service-storage/generated/schemas/partUploadAnswer';
import type { PartUploadStep } from '@service-storage/generated/schemas/partUploadStep';
import { err, ok, type Result } from 'neverthrow';
import { describe, expect, it } from 'vitest';
import {
  PARTS_UNSUPPORTED,
  type PartToSend,
  type PartUploadPorts,
  sendInParts,
} from './partUpload';
import type { SendFailure } from './uploadLink';

const PART_SIZE = 10;
/** Two full parts and five bytes. */
const SIZE = 25;

type StepResult = Result<PartUploadAnswer, ResultError[]>;
type PutResult = SendFailure | typeof PARTS_UNSUPPORTED | null;

const serverError = (code: string): ResultError[] => [{ code, message: code }];
const storageError = (status: number): ResultError[] => [
  { code: 'SERVER_ERROR', message: 'Upload failed', status },
];

/**
 * A server and storage that take every step, except what `answers` and `puts`
 * hold for the next ones of a kind.
 */
function uploads(
  answers: Partial<Record<PartUploadStep['step'], StepResult[]>> = {},
  puts: PutResult[] = []
) {
  const log: string[] = [];
  const progress: number[] = [];
  const usual = (step: PartUploadStep): PartUploadAnswer => {
    switch (step.step) {
      case 'start':
        return {
          step: 'started',
          uploadId: 'upload-1',
          partSize: PART_SIZE,
          partCount: Math.ceil(step.size / PART_SIZE),
        };
      case 'link':
        return { step: 'link', presignedUrl: `link-${step.partNumber}` };
      case 'complete':
        return { step: 'completed' };
      case 'abort':
        return { step: 'aborted' };
    }
  };
  const ports: PartUploadPorts = {
    entity: { documentId: 'document-1' },
    step: async (step) => {
      if (step.step !== 'link') log.push(step.step);
      return answers[step.step]?.shift() ?? ok(usual(step));
    },
    putPart: async ({ presignedUrl, offset, size, onProgress }: PartToSend) => {
      log.push(`${presignedUrl} ${offset}+${size}`);
      onProgress(null);
      const result = puts.shift() ?? null;
      if (result === null) onProgress(size);
      return result;
    },
    sleep: async (ms) => {
      log.push(`wait ${ms}`);
    },
    onProgress: (sent) => progress.push(sent),
  };
  return { ports, log, progress };
}

describe('sendInParts', () => {
  it('sends every byte once and counts progress over the whole file', async () => {
    const { ports, log, progress } = uploads();

    expect(await sendInParts(SIZE, ports)).toBeNull();

    expect(log).toEqual([
      'start',
      'link-1 0+10',
      'link-2 10+10',
      'link-3 20+5',
      'complete',
    ]);
    expect(progress).toEqual([0, 10, 10, 20, 20, 25]);
  });

  it.each<[string, SendFailure]>([
    ['the connection dropped', new TypeError('Failed to upload file')],
    ['its link expired', storageError(403)],
    ['storage had a fault', storageError(503)],
  ])('sends a part again, and only that one, when %s', async (_, failure) => {
    const { ports, log } = uploads({}, [null, failure, null]);

    expect(await sendInParts(SIZE, ports)).toBeNull();

    expect(log).toEqual([
      'start',
      'link-1 0+10',
      'link-2 10+10',
      'wait 1000',
      'link-2 10+10',
      'link-3 20+5',
      'complete',
    ]);
  });

  it('gives up on a part after four tries and drops the upload', async () => {
    const failure = storageError(503);
    const { ports, log } = uploads({}, [failure, failure, failure, failure]);

    expect(await sendInParts(SIZE, ports)).toBe(failure);

    expect(log.filter((entry) => entry.startsWith('link-1'))).toHaveLength(4);
    expect(log.at(-1)).toBe('abort');
    expect(log).not.toContain('complete');
  });

  it.each<[string, PutResult]>([
    ['storage refuses the part for good', storageError(413)],
    ['the upload was cancelled', new DOMException('Aborted', 'AbortError')],
    ['the installed app cannot send a part', PARTS_UNSUPPORTED],
  ])('stops at once when %s', async (_, failure) => {
    const { ports, log } = uploads({}, [failure]);

    expect(await sendInParts(SIZE, ports)).toBe(failure);

    expect(log).toEqual(['start', 'link-1 0+10', 'abort']);
  });

  it('leaves the file to the old way on a server without parts', async () => {
    const { ports, log } = uploads({ start: [err(serverError('NOT_FOUND'))] });

    expect(await sendInParts(SIZE, ports)).toBe(PARTS_UNSUPPORTED);

    expect(log).toEqual(['start']);
  });

  it('asks again for an answer to the last step that got lost', async () => {
    const { ports, log } = uploads({
      complete: [err(serverError('NETWORK_ERROR'))],
    });

    expect(await sendInParts(SIZE, ports)).toBeNull();

    expect(log.slice(-3)).toEqual(['complete', 'wait 1000', 'complete']);
  });

  it('reports parts the server misses without asking again', async () => {
    const failure = serverError('CONFLICT');
    const { ports, log } = uploads({ complete: [err(failure)] });

    expect(await sendInParts(SIZE, ports)).toBe(failure);

    expect(log.slice(-2)).toEqual(['complete', 'abort']);
  });
});
