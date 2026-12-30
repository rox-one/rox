import type { CaptureSource } from '@service-storage/generated/schemas/captureSource';
import type { CreateKbRecordCommand } from '@service-storage/generated/schemas/createKbRecordCommand';

const TEXT_EXTENSIONS = new Set(['md', 'markdown', 'txt']);
const HTML_EXTENSIONS = new Set(['html', 'htm']);
const EML_EXTENSIONS = new Set(['eml']);

export const MAX_KB_FILE_CAPTURE_BYTES = 10 * 1024 * 1024;

function normalizeExtension(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  if (dot <= 0 || dot === fileName.length - 1) return 'bin';
  const ext = fileName.slice(dot + 1).toLowerCase();
  if (ext === 'markdown') return 'md';
  if (ext === 'htm') return 'html';
  return ext;
}

function encodeBytesBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

async function readFileBytes(file: File): Promise<Uint8Array> {
  if (typeof file.arrayBuffer === 'function') {
    return new Uint8Array(await file.arrayBuffer());
  }
  return await new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(new Uint8Array(reader.result));
      } else {
        reject(new Error('Expected ArrayBuffer from FileReader'));
      }
    };
    reader.onerror = () =>
      reject(reader.error ?? new Error('Failed reading file bytes'));
    reader.readAsArrayBuffer(file);
  });
}

function isTextExtension(ext: string): boolean {
  return (
    EML_EXTENSIONS.has(ext) ||
    HTML_EXTENSIONS.has(ext) ||
    TEXT_EXTENSIONS.has(ext)
  );
}

/** The text of a UTF-8 file. The server reads files in another encoding. */
function decodeUtf8(bytes: Uint8Array): string | undefined {
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return text.includes('\0') ? undefined : text;
  } catch {
    return undefined;
  }
}

/**
 * Convert a browser `File` into a `CreateKbRecordCommand` for `/kb/v1/records`.
 * UTF-8 text, HTML and EML files go as text, everything else as base64.
 */
export async function fileToCreateKbRecordCommand(
  file: File,
  options: {
    databaseId?: string;
    groupId?: string;
    captureSource?: CaptureSource;
    tags?: string[];
    /** Reads the words of a PDF, which the server only finds by name. */
    readPdfText?: (bytes: Uint8Array) => Promise<string>;
  } = {}
): Promise<CreateKbRecordCommand> {
  if (file.size > MAX_KB_FILE_CAPTURE_BYTES) {
    throw new Error(
      `KB file "${file.name}" exceeds the ${Math.floor(MAX_KB_FILE_CAPTURE_BYTES / (1024 * 1024))} MiB upload limit`
    );
  }
  const ext = normalizeExtension(file.name);
  const bytes = await readFileBytes(file);
  if (bytes.byteLength > MAX_KB_FILE_CAPTURE_BYTES) {
    throw new Error(
      `KB file "${file.name}" exceeds the ${Math.floor(MAX_KB_FILE_CAPTURE_BYTES / (1024 * 1024))} MiB upload limit`
    );
  }

  const base: CreateKbRecordCommand = {
    title: file.name,
    fileName: file.name,
    fileType: ext,
    captureSource: options.captureSource ?? 'upload',
    databaseId: options.databaseId ?? null,
    groupId: options.groupId ?? null,
    tags: options.tags ?? [],
  };

  const captureSource =
    options.captureSource ??
    (EML_EXTENSIONS.has(ext) ? 'mail_forward' : base.captureSource);
  const text = isTextExtension(ext) ? decodeUtf8(bytes) : undefined;
  if (text === undefined) {
    const pdfText = ext === 'pdf' ? await options.readPdfText?.(bytes) : '';
    return {
      ...base,
      captureSource,
      contentBase64: encodeBytesBase64(bytes),
      ...(pdfText && { content: pdfText }),
    };
  }

  if (EML_EXTENSIONS.has(ext)) return { ...base, captureSource, rawEml: text };
  if (HTML_EXTENSIONS.has(ext)) return { ...base, html: text };
  return { ...base, content: text };
}

/** Split a comma-separated list into trimmed non-empty strings. */
export function parseCommaList(raw: string): string[] {
  return raw
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}
