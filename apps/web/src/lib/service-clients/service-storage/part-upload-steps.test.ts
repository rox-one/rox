import { statusError } from '@core/util/safeFetch';
import { err, ok } from 'neverthrow';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ fetchWithToken: vi.fn() }));
vi.mock('@core/util/fetchWithToken', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  fetchWithToken: mocks.fetchWithToken,
}));

import { storageServiceClient } from './client';

const START = { step: 'start', size: 100_000_000 } as const;

/** Answers every request with `status`, read the way the real fetch does. */
function answerWith(status: number) {
  mocks.fetchWithToken.mockImplementation(async (_url, init) => {
    if (status === 200) return ok({ step: 'aborted' });
    const response = new Response(null, { status });
    const filtered = await init.errorResponseFilter?.(response);
    return err([filtered ?? statusError(status)]);
  });
}

beforeEach(() => vi.resetAllMocks());

describe('the steps of an upload in parts', () => {
  it('go to the document or folder request they are for', async () => {
    answerWith(200);

    await storageServiceClient.runDocumentPartUploadStep({
      documentId: 'doc',
      step: START,
    });
    await storageServiceClient.runFolderPartUploadStep({
      requestId: 'request',
      step: START,
    });

    expect(
      mocks.fetchWithToken.mock.calls.map(([url, { method, body }]) => [
        new URL(url).pathname,
        method,
        JSON.parse(body),
      ])
    ).toEqual([
      ['/dss/documents/doc/part_upload', 'POST', START],
      ['/dss/projects/upload_extract/request/part_upload', 'POST', START],
    ]);
  });

  it.each([
    // An old server takes the path for a document version, which has no POST.
    [405, 'NOT_FOUND'],
    [404, 'NOT_FOUND'],
    [409, 'CONFLICT'],
    [500, 'SERVER_ERROR'],
  ])('a %i answer reads as %s', async (status, code) => {
    answerWith(status);

    const result = await storageServiceClient.runDocumentPartUploadStep({
      documentId: 'doc',
      step: START,
    });

    expect(result._unsafeUnwrapErr()[0].code).toBe(code);
  });
});
