import type { RoxClient } from '../../utils/client';
import { RoxApiError, RoxError, unwrap } from '../../utils/unwrap';
import { EditOutcomeUnknownError } from './ai-edit';
import type { Document } from './document';
import { DocumentVersion } from './version';

/** A file's content: its bytes, or text stored as UTF-8. */
export type FileContent = Uint8Array<ArrayBuffer> | ArrayBuffer | Blob | string;

/** Options for `Document.saveFile`. */
export interface SaveFileOptions {
  /**
   * `latestVersion()`, called before `bytes()`, or what the last `saveFile`
   * returned.
   */
  expectedVersion: DocumentVersion;
}

/**
 * The file was saved after `expectedVersion` (409); nothing was stored. Read
 * `latestVersion()` and then `bytes()` again, reapply your change and save
 * against that version.
 */
export class FileChangedError extends RoxApiError {
  constructor(data: unknown) {
    super(409, data);
    this.name = 'FileChangedError';
    this.message =
      'The file was saved since it was read; nothing was stored. Read it again and retry.';
  }
}

/** How to change a file that Rox's own editors hold live, by file type. */
const EDITED_LIVE: Readonly<Record<string, string>> = {
  md: 'edit() or setContent()',
  canvas: 'the canvas methods',
  spreadsheet: 'the spreadsheet methods',
  xlsx: 'the spreadsheet methods',
  docx: 'editWord()',
  pptx: 'editPresentation()',
};

/** A file's content as a request body. */
export function toBlob(content: FileContent): Blob {
  return content instanceof Blob ? content : new Blob([content]);
}

/** Store the file over one version; `Document.saveFile` calls this. */
export async function writeFile(
  client: RoxClient,
  document: Document,
  content: FileContent,
  options: SaveFileOptions,
): Promise<DocumentVersion> {
  const { expectedVersion } = options;
  if (expectedVersion.document.id !== document.id)
    throw new RoxError('expectedVersion is a version of another document');
  const fileType = await document.fileType();
  const instead = fileType ? EDITED_LIVE[fileType] : undefined;
  // The editor's live content would not see a file stored beside it.
  if (instead)
    throw new RoxError(
      `a ${fileType} document is not saved as a file; change it with ${instead}`,
    );
  const result = await client.storage.saveDocumentFile({
    path: { document_id: document.id },
    query: { expectedVersion: expectedVersion.id },
    body: toBlob(content),
  });
  const status = result.response?.status;
  if (status === 409) throw new FileChangedError(result.error);
  if (status === 502 || status === 504)
    throw new EditOutcomeUnknownError(result.error, status);
  if (result.error !== undefined && result.response === undefined)
    throw new EditOutcomeUnknownError(result.error, 0);
  return DocumentVersion.byId(client, document, unwrap(result).version);
}
