import { describe, expect, test } from 'bun:test';
import type { SaveDocumentFileData } from '../../../generated/storage/types.gen';
import type { RoxClient } from '../../utils/client';
import { RoxError } from '../../utils/unwrap';
import { EditOutcomeUnknownError } from './ai-edit';
import { Document } from './document';
import { FileChangedError } from './file';

const DOCUMENT_ID = '0190b6a5-6a40-7c4e-8b1e-2f6d1f0a9c11';
const OTHER_ID = '0190b6a5-6a40-7c4e-8b1e-2f6d1f0a9c12';

/** A document of one file type whose saves get one answer. */
function setup(fileType: string, answer: () => unknown) {
  const saves: Pick<SaveDocumentFileData, 'path' | 'query' | 'body'>[] = [];
  let version = 7;
  const client = {
    storage: {
      getDocument: async () => ({
        data: {
          error: false,
          data: {
            documentMetadata: { fileType, documentVersionId: version },
          },
        },
      }),
      saveDocumentFile: async (request: (typeof saves)[number]) => {
        saves.push(request);
        return answer();
      },
    },
  } as unknown as RoxClient;
  return {
    saves,
    document: Document.byId(client, DOCUMENT_ID),
    other: Document.byId(client, OTHER_ID),
    someoneSaves: () => {
      version += 1;
    },
  };
}

describe('Document.saveFile', () => {
  test('stores the bytes over the version it was given and returns the new one', async () => {
    const { document, saves } = setup('csv', () => ({ data: { version: 8 } }));

    const saved = await document.saveFile('name,amount\nAcme,1200\n', {
      expectedVersion: await document.latestVersion(),
    });

    expect(saved.id).toBe(8);
    expect(saved.document.id).toBe(DOCUMENT_ID);
    expect(saves).toHaveLength(1);
    expect(saves[0]?.path).toEqual({ document_id: DOCUMENT_ID });
    expect(saves[0]?.query).toEqual({ expectedVersion: 7 });
    expect(await new Response(saves[0]?.body).text()).toBe(
      'name,amount\nAcme,1200\n',
    );
  });

  test('reads the latest version fresh, never from the loaded detail', async () => {
    const { document, someoneSaves } = setup('csv', () => ({}));
    expect(await document.fileType()).toBe('csv');
    expect((await document.latestVersion()).id).toBe(7);
    someoneSaves();
    expect((await document.latestVersion()).id).toBe(8);
  });

  test('says so when someone saved the file since', async () => {
    const { document } = setup('csv', () => ({
      error: { latestVersion: 9 },
      response: { status: 409 },
    }));
    const call = document.saveFile('x', {
      expectedVersion: document.version(7),
    });
    await expect(call).rejects.toThrow(FileChangedError);
  });

  test.each([
    ['a gateway timeout', { error: {}, response: { status: 504 } }],
    ['no response', { error: new Error('socket closed') }],
  ])('reports an unknown outcome on %s', async (_name, answer) => {
    const { document } = setup('csv', () => answer);
    const call = document.saveFile('x', {
      expectedVersion: document.version(7),
    });
    await expect(call).rejects.toThrow(EditOutcomeUnknownError);
  });

  test.each(['md', 'canvas', 'spreadsheet', 'xlsx', 'docx', 'pptx'])(
    'sends nothing for a %s document, which an editor holds live',
    async (fileType) => {
      const { document, saves } = setup(fileType, () => ({
        data: { version: 8 },
      }));
      const call = document.saveFile('x', {
        expectedVersion: document.version(7),
      });
      await expect(call).rejects.toThrow('is not saved as a file');
      expect(saves).toEqual([]);
    },
  );

  test("refuses another document's version", async () => {
    const { document, other, saves } = setup('csv', () => ({
      data: { version: 8 },
    }));
    const call = document.saveFile('x', { expectedVersion: other.version(7) });
    await expect(call).rejects.toThrow(RoxError);
    expect(saves).toEqual([]);
  });
});
