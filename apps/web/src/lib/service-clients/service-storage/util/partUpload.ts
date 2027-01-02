import type { ResultError } from '@core/util/result';
import { Telemetry } from '@rox-one/observability';
import type { PartUploadAnswer } from '@service-storage/generated/schemas/partUploadAnswer';
import type { PartUploadStep } from '@service-storage/generated/schemas/partUploadStep';
import type { Result } from 'neverthrow';
import type { SendFailure } from './uploadLink';

/**
 * Files larger than this go in parts. A proxy in front of storage can refuse a
 * request body over 100 MB, however the bytes are counted.
 */
export const SEND_WHOLE_MAX_BYTES = 90_000_000;

/** Pauses before a step or a part is tried again. */
const RETRY_PAUSES_MS = [1_000, 4_000, 15_000];

/** Server answers that stay the same however often a step is asked for. */
const FINAL_ANSWERS = new Set([
  'NOT_FOUND',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'CONFLICT',
  'GONE',
]);

/** The installed app predates sending a part of a file it holds. */
export const PARTS_UNSUPPORTED = 'unsupported';

export type PartToSend = {
  presignedUrl: string;
  offset: number;
  size: number;
  /** Bytes of this part sent so far, null where that can't be told. */
  onProgress: (sent: number | null) => void;
};

export type PartUploadPorts = {
  /** What the file becomes, for traces. */
  entity: { documentId: string } | { requestId: string };
  /** Asks the server for the next step of this file's upload. */
  step: (
    step: PartUploadStep
  ) => Promise<Result<PartUploadAnswer, ResultError[]>>;
  putPart: (
    part: PartToSend
  ) => Promise<SendFailure | typeof PARTS_UNSUPPORTED | null>;
  sleep: (ms: number) => Promise<void>;
  /** Bytes of the file sent so far. */
  onProgress?: (sent: number) => void;
};

/**
 * Sends a file of `size` bytes in parts, each through a link of its own, so a
 * dropped connection or a sleeping computer costs one part instead of the
 * whole file. Resolves to null once storage has the file, to why it has not,
 * or to `unsupported` when nothing was sent and the whole file should go in
 * one request, the way servers and apps before this expect.
 */
export function sendInParts(
  size: number,
  ports: PartUploadPorts
): Promise<SendFailure | typeof PARTS_UNSUPPORTED | null> {
  return Telemetry.span('storage_upload.parts', async (span) => {
    span.setAttr('storage_upload.bytes', size);
    if ('documentId' in ports.entity) {
      span.setAttr('document.id', ports.entity.documentId);
    } else {
      span.setAttr('folder_upload.request_id', ports.entity.requestId);
    }
    const end = <T>(outcome: string, result: T) => {
      span.setAttr('storage_upload.outcome', outcome);
      return result;
    };

    const started = await retried(ports, async () => {
      const answer = await ports.step({ step: 'start', size });
      return answer.isErr() ? answer.error : answer.value;
    });
    if (isFailure(started)) {
      // A server that predates uploads in parts knows no such route.
      return failureCode(started) === 'NOT_FOUND'
        ? end('unsupported', PARTS_UNSUPPORTED)
        : end('not_started', started);
    }
    if (started.step !== 'started') return end('not_started', unexpected());

    const { uploadId, partSize, partCount } = started;
    span.setAttr('storage_upload.parts', partCount);
    const abort = async () => {
      // Best effort: a server that can't be reached keeps the parts.
      const aborted = await ports.step({ step: 'abort', uploadId });
      if (aborted.isErr()) {
        Telemetry.warn('storage_upload.abort_failed', {
          'storage_upload.error': aborted.error[0]?.code,
        });
      }
    };

    for (let index = 0; index < partCount; index++) {
      const offset = index * partSize;
      const sent = await retried(ports, async () => {
        const link = await ports.step({
          step: 'link',
          uploadId,
          size,
          partNumber: index + 1,
        });
        if (link.isErr()) return link.error;
        if (link.value.step !== 'link') return unexpected();
        return ports.putPart({
          presignedUrl: link.value.presignedUrl,
          offset,
          size: Math.min(partSize, size - offset),
          onProgress: (bytes) => ports.onProgress?.(offset + (bytes ?? 0)),
        });
      });
      if (sent === null) continue;
      await abort();
      return sent === PARTS_UNSUPPORTED
        ? end('unsupported', sent)
        : end('part_failed', sent);
    }

    const completed = await retried(ports, async () => {
      const answer = await ports.step({ step: 'complete', uploadId, size });
      return answer.isErr() ? answer.error : answer.value;
    });
    if (isFailure(completed)) {
      await abort();
      return end('not_completed', completed);
    }
    return completed.step === 'completed'
      ? end('uploaded', null)
      : end('not_completed', unexpected());
  });
}

/** Runs `attempt` again, after a pause, while another try can help. */
async function retried<T>(
  { sleep }: Pick<PartUploadPorts, 'sleep'>,
  attempt: () => Promise<T | SendFailure>
): Promise<T | SendFailure> {
  for (const pause of RETRY_PAUSES_MS) {
    const result = await attempt();
    if (!isFailure(result) || !worthAnotherTry(result)) return result;
    await sleep(pause);
  }
  return attempt();
}

function isFailure(result: unknown): result is SendFailure {
  return Array.isArray(result) || result instanceof Error;
}

/**
 * Only storage's answers carry a status. Its 403 is a link that expired before
 * the part started; every attempt asks for a new one.
 */
function worthAnotherTry(failure: SendFailure): boolean {
  if (failure instanceof Error) return failure.name !== 'AbortError';
  const status = failure[0]?.status;
  if (status === undefined) {
    return !FINAL_ANSWERS.has(failureCode(failure) ?? '');
  }
  return status === 403 || status === 408 || status === 429 || status >= 500;
}

function failureCode(failure: SendFailure): string | undefined {
  return failure instanceof Error ? undefined : failure[0]?.code;
}

function unexpected(): SendFailure {
  return new Error('Unexpected answer to an upload step');
}
