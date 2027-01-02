import { analytics } from '@app/lib/analytics';
import { t } from '@app/lib/i18n';
import type { FileTypeString, MimeType } from '@core/block';
import { getFolderZipSha256 } from '@core/client/zipWorkerClient';
import { toast } from '@core/component/Toast/Toast';
import {
  trackUpload,
  type UploadProgressHandle,
} from '@core/component/UploadProgress/uploadProgress';
import { blockAcceptedMimetypeToFileExtension } from '@core/constant/allBlocks';
import { PaywallKey, usePaywallState } from '@core/constant/PaywallState';
import {
  discardNativeStagedFile,
  getUploadFileSize,
  isPartUploadUnsupported,
  nativeUploadChecksum,
  resolveUploadSource,
  type UploadSource,
  uploadNativeStagedFileToPresignedUrl,
} from '@core/mobile/nativeStagedUpload';
import { fireAndForget } from '@core/util/fireAndForget';
import { holdAutomaticReload } from '@core/util/reloadForNewerBuild';
import { type ResultError, ThrownResultError } from '@core/util/result';
import { beginRoxTransfer } from '@core/util/rox-activity';
import { sleep } from '@core/util/sleep';
import { cacheSessionGeneration } from '@graphql-cache/session-generation';
import { cachedUserId } from '@queries/auth/cached-user-id';
import { refetchSoupEntity } from '@queries/soup/cache';
import { waitForDocumentContentReady } from '@queries/storage/document-location';
import { refreshActiveGraphqlFoldersQueries } from '@queries/storage/graphql-folders';
import { Telemetry } from '@rox-one/observability';
import {
  DOCUMENT_NAME_TOO_LONG_CODE,
  storageServiceClient,
} from '@service-storage/client';
import type { UploadFolderProgress } from '@service-storage/generated/schemas/uploadFolderProgress';
import { filenameWithoutExtension } from '@service-storage/util/filename';
import { uploadToPresignedUrl } from '@service-storage/util/uploadToPresignedUrl';
import { storageWS } from '@service-storage/websocket';
import { match } from 'ts-pattern';
import { FileTypeMap } from '../fileTypeMap';
import { waitForFolderUpload } from './folderUploadStatus';
import {
  PARTS_UNSUPPORTED,
  type PartToSend,
  SEND_WHOLE_MAX_BYTES,
  sendInParts,
} from './partUpload';
import {
  forgetPendingFolderUpload,
  type PendingFolderUpload,
  readPendingFolderUploads,
  rememberPendingFolderUpload,
} from './pendingFolderUploads';
import { uploadDocx } from './uploadDocx';
import { type SendFailure, watchUploadLink } from './uploadLink';

/**
 * Thrown when the backend rejects a document name as too long. Carries the
 * limit so the UI can render its own copy without hardcoding the number.
 */
export class DocumentNameTooLongError extends Error {
  constructor(public readonly maxLength?: number) {
    super('Document name too long');
    this.name = 'DocumentNameTooLongError';
  }
}

type DocumentUploadResult = {
  type: 'document';
  name: string;
  documentId: string;
  fileType: FileTypeString | undefined;
};

type PendingFolderUploadResult = {
  type: 'folder';
  name: string;
  requestId: string;
  projectId: Promise<string | undefined>;
};

export type UploadSuccess = DocumentUploadResult | PendingFolderUploadResult;

export type UploadFileOptions = {
  // upload to a specific project
  projectId?: string;
  // hide the upload progress indicator toast
  hideProgressIndicator?: boolean;
  // An enclosing attachment operation is already tracking this transfer.
  transferOwner?: 'caller';
  // skip waiting for docx processing before returning success response (i.e. unzipping bom parts or pdf conversion)
  skipWaitForDocxProcessing?: boolean;
  // skip analytics tracking
  skipAnalytics?: boolean;
  // if a zip file is uploaded, extract as a folder
  unzipFolder?: boolean;
  // maps to a preferred dss file type
  fileType?: FileTypeString;
};

/** @internal you should be using core/util/upload */
export async function upload(
  file: File,
  options?: UploadFileOptions
): Promise<UploadSuccess> {
  const name = filenameWithoutExtension(file.name) ?? file.name;
  const progress = options?.hideProgressIndicator
    ? undefined
    : trackUpload(name, getUploadFileSize(file));
  // Inline attachment chips suppress the toast, not the transfer itself.
  const finish =
    options?.transferOwner === 'caller'
      ? undefined
      : beginRoxTransfer('upload');

  try {
    const result = await uploadWithProgress(file, name, options, progress);
    if (result.type === 'folder') {
      // The server phase owns its own activity, including after a reload.
      finish?.();
      fireAndForget(
        result.projectId.finally(() => progress?.done()),
        'file-upload'
      );
    } else {
      finish?.('success');
      progress?.done();
    }
    return result;
  } catch (error) {
    finish?.('error');
    progress?.done();
    throw error;
  }
}

async function uploadWithProgress(
  file: File,
  name: string,
  options: UploadFileOptions | undefined,
  progress: UploadProgressHandle | undefined
): Promise<UploadSuccess> {
  const { showPaywall } = usePaywallState();

  // TODO: remove toast logic from dss upload util
  const handleUploadError = (
    err: ResultError<string>[] | Error | string
  ): never => {
    if (err instanceof Error) throw err;
    if (Array.isArray(err)) {
      if (err[0]?.code === DOCUMENT_NAME_TOO_LONG_CODE) {
        let maxLength: number | undefined;
        try {
          maxLength = (JSON.parse(err[0].message) as { maxLength?: number })
            .maxLength;
        } catch {
          maxLength = undefined;
        }
        throw new DocumentNameTooLongError(maxLength);
      }

      const isPaywallError = err[0]?.message.includes('403');
      if (isPaywallError) {
        showPaywall(PaywallKey.FILE_LIMIT);
        throw new ThrownResultError([
          { code: 'FORBIDDEN', message: 'Forbidden', status: 403 },
        ]);
      }

      throw new ThrownResultError(err);
    }

    throw new Error(err);
  };

  const { type: mimeType } = file;

  // Determine file type and mime type
  let fileTypeOrExtension =
    options?.fileType || blockAcceptedMimetypeToFileExtension[mimeType];
  const fileExtension = file.name.split('.').pop()?.toLowerCase();

  // Many file types have "" as the mimeType on upload
  // In that case, we default to the file extension as the fileType
  if (!fileTypeOrExtension) {
    fileTypeOrExtension = fileExtension ?? '';
  }
  const isZip = fileTypeOrExtension === 'zip';

  if (!options?.skipAnalytics) {
    analytics.track('upload_file', {
      fileType: fileTypeOrExtension,
      fileName: file.name,
      fileSize: getUploadFileSize(file),
      destination: 'dss',
      folder: isZip,
    });
  }

  if (isZip && options?.unzipFolder) {
    return uploadFolderZip(file, name, options, progress, handleUploadError);
  }

  let source: UploadSource;
  try {
    source = await resolveUploadSource(file, progress?.preparing);
  } catch (error) {
    return handleUploadError(error instanceof Error ? error : String(error));
  }
  const { sha } = source;
  const putFile = async (
    presignedUrl: string,
    type: MimeType
  ): Promise<SendFailure | null> => {
    if (source.kind === 'file') {
      const failure = await putInBrowser({
        presignedUrl,
        buffer: source.file,
        sha,
        type,
        onProgress: progress?.sending,
      });
      if (failure) return failure;
      progress?.processing();
      return null;
    }
    // Native builds before progress reporting never call `onProgress`.
    progress?.sending(null);
    try {
      await uploadNativeStagedFileToPresignedUrl(
        { ...source.staged, mimeType: type },
        presignedUrl,
        nativeUploadChecksum(sha),
        { onProgress: progress?.sending }
      );
      progress?.processing();
      return null;
    } catch (error) {
      return nativeUploadFailure(error);
    }
  };

  const putPart =
    (type: MimeType) =>
    async ({ presignedUrl, offset, size, onProgress }: PartToSend) => {
      if (source.kind === 'file') {
        return putInBrowser({
          presignedUrl,
          buffer: source.file.slice(offset, offset + size),
          type,
          onProgress,
        });
      }
      onProgress(0);
      try {
        await uploadNativeStagedFileToPresignedUrl(
          { ...source.staged, mimeType: type },
          presignedUrl,
          undefined,
          { onProgress, part: { offset, size } }
        );
        return null;
      } catch (error) {
        if (isPartUploadUnsupported(error)) return PARTS_UNSUPPORTED;
        return nativeUploadFailure(error);
      }
    };

  const sendFile = async (
    documentId: string,
    presignedUrl: string,
    type: MimeType
  ): Promise<{ failure: SendFailure | null; linkExpired: boolean }> => {
    const needsNewLink = watchUploadLink(presignedUrl);
    if (source.size > SEND_WHOLE_MAX_BYTES) {
      const failure = await sendInParts(source.size, {
        entity: { documentId },
        step: (step) =>
          storageServiceClient.runDocumentPartUploadStep({ documentId, step }),
        putPart: putPart(type),
        sleep,
        onProgress: progress?.sending,
      });
      if (failure !== PARTS_UNSUPPORTED) {
        if (failure === null) {
          progress?.processing();
          if (source.kind === 'staged') {
            await discardNativeStagedFile(source.staged);
          }
        }
        // Every part had a link of its own.
        return { failure, linkExpired: false };
      }
    }
    const failure = await putFile(presignedUrl, type);
    return { failure, linkExpired: failure !== null && needsNewLink(failure) };
  };

  const generation = cacheSessionGeneration.capture();

  const createAndSend = async () => {
    // Handle docx file upload
    let jobId: string | undefined;
    let docxProcessingPromise: Promise<boolean | undefined> | undefined;
    if (fileTypeOrExtension === 'docx') {
      const [uploadJobPromise, processingPromise] = uploadDocx(
        storageWS.underlyingWebsocket
      );

      jobId = await uploadJobPromise;
      if (jobId == null) {
        console.error('failed to upload docx', sha);
        return handleUploadError([
          {
            code: 'DOCX_UPLOAD_JOB_FAILED',
            message: 'Failed to upload docx file',
          },
        ]);
      }
      if (!options?.skipWaitForDocxProcessing)
        docxProcessingPromise = processingPromise;
    }

    const newfile = await storageServiceClient.createDocument({
      sha,
      documentName: file.name,
      jobId,
      projectId: options?.projectId,
      fileType: options?.fileType,
    });

    if (newfile.isErr()) {
      return handleUploadError(newfile.error);
    }

    const { metadata, presignedUrl, contentType, fileType } = newfile.value;

    const fallbackMime = fileType
      ? (FileTypeMap[fileType as keyof typeof FileTypeMap]?.mime as
          | MimeType
          | undefined)
      : undefined;
    const resolvedContentType = (contentType ||
      fallbackMime ||
      'application/octet-stream') as MimeType;

    const { failure, linkExpired } = await sendFile(
      metadata.documentId,
      presignedUrl,
      resolvedContentType
    );
    if (failure !== null) await removeCreatedDocument(metadata.documentId);
    return { metadata, fileType, docxProcessingPromise, failure, linkExpired };
  };

  let sent = await createAndSend();
  // The next document must not go to an account that signed in meanwhile.
  if (sent.linkExpired && cacheSessionGeneration.isCurrent(generation)) {
    Telemetry.warn('storage_upload.sent_again_with_new_link', {
      'storage_upload.document_id': sent.metadata.documentId,
    });
    sent = await createAndSend();
  }
  if (sent.failure !== null) return handleUploadError(sent.failure);

  const { metadata, fileType, docxProcessingPromise } = sent;
  const { documentId, documentVersionId } = metadata;

  // Document upload finalization is owned by the backend S3 ObjectCreated
  // pipeline. The event finalizer marks object-storage documents uploaded and
  // initializes markdown documents in sync-service.
  if (fileType !== 'docx') {
    const readyLocation = await waitForDocumentContentReady({
      documentId,
      versionId: documentVersionId,
    }).catch((error) => {
      console.warn('failed while waiting for document upload readiness', error);
      return undefined;
    });
    if (readyLocation?.content.state !== 'ready') {
      console.warn('document upload did not become ready before timeout', {
        documentId,
        fileType,
      });
    }
  }

  if (docxProcessingPromise) {
    await docxProcessingPromise;
  }

  if (cacheSessionGeneration.isCurrent(generation)) {
    refetchSoupEntity(documentId, 'document', {
      ownTouch: true,
      refreshGraphql: true,
    });
  }

  return {
    type: 'document',
    name,
    documentId,
    fileType,
  };
}

const FOLDER_ARRIVAL_NOTICE_MS = 5000;

/** Rust reports an answer from storage as `…: HTTP 403 Forbidden: …`. */
function nativeUploadStatus(error: unknown): number | undefined {
  const status = String(error).match(/: HTTP (\d{3})\b/)?.[1];
  return status ? Number(status) : undefined;
}

function nativeUploadFailure(error: unknown): SendFailure {
  console.error('Native staged upload failed', error);
  return [
    {
      code: 'NATIVE_UPLOAD_FAILED',
      message: 'Failed to upload file',
      status: nativeUploadStatus(error),
    },
  ];
}

async function putInBrowser(
  input: Parameters<typeof uploadToPresignedUrl>[0]
): Promise<SendFailure | null> {
  try {
    const result = await uploadToPresignedUrl(input);
    return result.isErr() ? result.error : null;
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error));
  }
}

async function removeCreatedDocument(documentId: string) {
  console.error('failed to upload', documentId, 'removing...');
  try {
    const removed = await storageServiceClient.deleteDocument({ documentId });
    if (removed.isErr()) throw new ThrownResultError(removed.error);
  } catch (deleteError) {
    console.error(
      'failed to remove document after upload failure',
      documentId,
      deleteError
    );
  }
}

async function folderArrived(requestId: string): Promise<boolean> {
  const extract = await storageServiceClient.projects.getUploadExtractStatus({
    requestId,
  });
  return extract.isOk() && extract.value.status !== 'pending';
}

/**
 * Sends a folder zipped by `zipFiles`. The zip is uploaded straight from the
 * picked files with the hash it was written with, so it is never read whole
 * into memory, then followed through the server's extraction.
 */
async function uploadFolderZip(
  file: File,
  name: string,
  options: UploadFileOptions,
  progress: UploadProgressHandle | undefined,
  handleUploadError: (err: ResultError<string>[] | Error | string) => never
): Promise<PendingFolderUploadResult> {
  const sha = getFolderZipSha256(file);
  if (!sha) return handleUploadError('Folder was not prepared for upload');

  const generation = cacheSessionGeneration.capture();
  const requestId = await Telemetry.span('folder_upload.send', async (span) => {
    span.setAttr('folder_upload.zip_bytes', file.size);

    const requestAndSend = async () => {
      const res = await storageServiceClient.projects.createUploadZipRequest({
        sha,
        name,
        parentId: options.projectId,
      });
      if (res.isErr()) {
        return handleUploadError(res.error);
      }

      const { presignedUrl, requestId } = res.value;
      if (!presignedUrl || !requestId) {
        return handleUploadError('Failed to upload zip file');
      }
      span.setAttr('folder_upload.request_id', requestId);

      const needsNewLink = watchUploadLink(presignedUrl);
      if (file.size > SEND_WHOLE_MAX_BYTES) {
        const failure = await sendInParts(file.size, {
          entity: { requestId },
          step: (step) =>
            storageServiceClient.runFolderPartUploadStep({
              requestId,
              step,
            }),
          putPart: ({ offset, size, ...part }) =>
            putInBrowser({
              ...part,
              buffer: file.slice(offset, offset + size),
              type: 'application/zip',
            }),
          sleep,
          onProgress: progress?.sending,
        });
        if (failure !== PARTS_UNSUPPORTED) {
          // The answer to the last step can get lost after the folder arrived.
          const arrived = failure !== null && (await folderArrived(requestId));
          return {
            requestId,
            failure: arrived ? null : failure,
            linkExpired: false,
          };
        }
      }
      const failure = await putInBrowser({
        presignedUrl,
        buffer: file,
        sha,
        type: 'application/zip',
        onProgress: progress?.sending,
      });
      const linkExpired = failure !== null && needsNewLink(failure);
      return { requestId, failure, linkExpired };
    };

    let sent = await requestAndSend();
    if (sent.linkExpired && cacheSessionGeneration.isCurrent(generation)) {
      // A lost answer looks like a failed transfer, and sending a folder that
      // did arrive again would add it twice. Storage tells the server of an
      // arrival with a short delay.
      await sleep(FOLDER_ARRIVAL_NOTICE_MS);
      const extract =
        await storageServiceClient.projects.getUploadExtractStatus({
          requestId: sent.requestId,
        });
      if (extract.isOk() && extract.value.status !== 'pending') {
        return sent.requestId;
      }
      if (extract.isOk()) {
        span.event('folder_upload.sent_again_with_new_link');
        sent = await requestAndSend();
      }
    }
    if (sent.failure !== null) return handleUploadError(sent.failure);
    return sent.requestId;
  });
  progress?.processing(null);

  // Lets a tab opened or reloaded later show how the folder ends.
  const userId = cachedUserId();
  const sentAt = Date.now();
  if (userId) rememberPendingFolderUpload(userId, { requestId, name, sentAt });

  return {
    type: 'folder',
    name,
    requestId,
    projectId: settleFolderUpload(requestId, name, progress, {
      userId,
      sentAt,
      resumed: false,
      generation,
    }),
  };
}

/**
 * Request ids this tab has followed, so it shows each folder's end once even
 * if another tab's write brings back a record it already settled.
 */
const followedFolderUploads = new Set<string>();

/**
 * Follows the account's pending folders that this tab isn't following yet,
 * sent before the page loaded or from another tab, showing each as
 * Processing until the server says how it ended.
 */
export function resumePendingFolderUploads(userId: string): Promise<void>[] {
  return readPendingFolderUploads(userId)
    .filter((upload) => !followedFolderUploads.has(upload.requestId))
    .map((upload) => followResumedFolderUpload(userId, upload));
}

async function followResumedFolderUpload(
  userId: string,
  upload: PendingFolderUpload
) {
  const progress = trackUpload(upload.name, 0);
  progress.processing(null);
  try {
    await settleFolderUpload(upload.requestId, upload.name, progress, {
      userId,
      sentAt: upload.sentAt,
      resumed: true,
      generation: cacheSessionGeneration.capture(),
    });
  } finally {
    progress.done();
  }
}

function partialUploadMessage(
  name: string,
  progress: UploadFolderProgress | undefined
): string {
  if (!progress || progress.filesFailed === 0) {
    return t('appMessages.uploadSomeFailed', { name });
  }
  return t('appMessages.uploadPartial', {
    name,
    failed: progress.filesFailed,
    total: progress.filesTotal,
  });
}

function refreshUploadedFolder(
  projectId: string | undefined,
  generation: string
) {
  if (!projectId || !cacheSessionGeneration.isCurrent(generation)) return;
  refetchSoupEntity(projectId, 'project', {
    ownTouch: true,
    refreshGraphql: true,
  });
  fireAndForget(refreshActiveGraphqlFoldersQueries(), 'folder-upload');
}

/**
 * Waits for the server to finish the folder and tells the user how it ended.
 * Resolves to the created folder's id, or undefined when there is none.
 */
async function settleFolderUpload(
  requestId: string,
  name: string,
  progress: UploadProgressHandle | undefined,
  follow: {
    userId: string | undefined;
    sentAt: number;
    resumed: boolean;
    generation: string;
  }
): Promise<string | undefined> {
  followedFolderUploads.add(requestId);
  const { generation } = follow;
  // A reload resumes the folder, but an automatic one would still interrupt it.
  const releaseReloadHold = holdAutomaticReload();
  const finish = beginRoxTransfer('upload');
  let status: 'success' | 'error' | 'cancel' = 'error';
  try {
    const outcome = await Telemetry.span(
      'folder_upload.server',
      async (span) => {
        span.setAttr('folder_upload.request_id', requestId);
        span.setAttr('folder_upload.resumed', follow.resumed);
        const outcome = await waitForFolderUpload(
          requestId,
          (fraction) => progress?.processing(fraction),
          { sentAt: follow.sentAt }
        );
        span.setAttr('folder_upload.outcome', outcome.status);
        if (outcome.status === 'failed' || outcome.status === 'unknown') {
          span.error(new Error(`folder upload ended ${outcome.status}`));
        }
        return outcome;
      }
    );
    if (follow.userId) forgetPendingFolderUpload(follow.userId, requestId);
    if (outcome.status === 'completed') status = 'success';
    else if (outcome.status === 'unknown') status = 'cancel';
    return match(outcome)
      .with({ status: 'completed' }, ({ projectId }) => {
        refreshUploadedFolder(projectId, generation);
        toast.success(t('appMessages.uploaded', { name }));
        return projectId;
      })
      .with({ status: 'partially_completed' }, ({ projectId, progress }) => {
        refreshUploadedFolder(projectId, generation);
        toast.alert(partialUploadMessage(name, progress));
        return projectId;
      })
      .with({ status: 'failed' }, () => {
        toast.failure(t('appMessages.uploadFailedNamed', { name }));
        return undefined;
      })
      .with({ status: 'unknown' }, () => {
        // A resumed folder may have been sent long ago; don't promise it soon.
        toast.alert(
          follow.resumed
            ? t('appMessages.uploadUnconfirmed', { name })
            : t('appMessages.uploadUnconfirmedLater', { name })
        );
        return undefined;
      })
      .exhaustive(() => undefined);
  } finally {
    finish(status);
    releaseReloadHold();
  }
}
