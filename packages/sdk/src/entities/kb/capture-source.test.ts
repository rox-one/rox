import { describe, expect, test } from 'bun:test';
import type { KbCaptureSourceData } from '../../../generated/storage/types.gen';
import type { RoxClient } from '../../utils/client';
import { RoxError } from '../../utils/unwrap';
import { KbNamespace } from './namespace';
import { KbRecord } from './record';

function setup() {
  const requests: KbCaptureSourceData['body'][] = [];
  const client = {
    storage: {
      kbCaptureSource: async ({ body }: Pick<KbCaptureSourceData, 'body'>) => {
        requests.push(body);
        return {
          data: {
            records: [{ id: 'doc_1', name: 'Post.md' }],
            fetchedCount: 60,
            duplicateCount: 9,
            truncatedCount: 50,
          },
        };
      },
    },
  } as unknown as RoxClient;
  return { kb: new KbNamespace(client), requests };
}

describe('kb.captureSource', () => {
  test('sends handles as ids and returns record handles with the counts', async () => {
    const { kb, requests } = setup();
    const captured = await kb.captureSource({
      kind: 'feed',
      url: 'https://example.com/feed.xml',
      database: kb.database('db-1'),
      group: kb.group('grp-1'),
      tags: ['news'],
    });

    expect(requests).toEqual([
      {
        kind: 'feed',
        url: 'https://example.com/feed.xml',
        payload: null,
        transcriptUrl: null,
        databaseId: 'db-1',
        groupId: 'grp-1',
        tags: ['news'],
      },
    ]);
    expect(captured.records[0]).toBeInstanceOf(KbRecord);
    expect(captured.records[0]?.id).toBe('doc_1');
    expect(captured).toMatchObject({
      fetchedCount: 60,
      duplicateCount: 9,
      truncatedCount: 50,
    });
  });

  test('refuses an unknown option instead of capturing somewhere else', async () => {
    const { kb, requests } = setup();
    const call = kb.captureSource({
      kind: 'web_page',
      url: 'https://example.com',
      databaseId: 'db-1',
    } as unknown as Parameters<KbNamespace['captureSource']>[0]);
    await expect(call).rejects.toThrow(RoxError);
    expect(requests).toEqual([]);
  });
});
