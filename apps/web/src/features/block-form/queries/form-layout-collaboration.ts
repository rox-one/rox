/**
 * The shared layout's production wiring: the forms service seeds and
 * publishes it (`POST /forms/{id}/collaboration`), the sync service carries
 * it on the collab surface the form owns, under the form's own id.
 */
import { t } from '@app/lib/i18n';
import { getCollabSurfaceToken } from '@core/collab-surface/token';
import { collaborateOnForm } from '@queries/storage/forms';
import type { FormCollaboration } from '@service-storage/generated/schemas/formCollaboration';
import { createCollabSurfaceSource } from '@service-sync/source';
import { ResultAsync } from 'neverthrow';
import { createMemo } from 'solid-js';
import { match } from 'ts-pattern';
import type {
  FormLayoutCollaboration,
  FormLayoutSave,
  FormWriteFailure,
} from '../context/form-context';
import {
  createFormCollaborationSession,
  FormFlushError,
} from './form-collaboration';
import { toFormLayout, toLayoutDocument } from './form-detail';
import { publicationMessage } from './form-publication';

/**
 * Opens the form's shared layout, seeding it from the published one the
 * first time, or publishes what it holds. The detail it answers seeds the
 * form's cache.
 */
async function collaborate(formId: string): Promise<FormCollaboration> {
  const result = await collaborateOnForm(formId);
  if (result.isErr())
    throw new Error(
      result.error[0]?.message ?? t('formEditor.openForEditingFailed')
    );
  return result.value;
}

/** Why the layout isn't published yet, in words the builder shows. */
export function flushFailureOf(error: unknown): FormWriteFailure {
  if (!(error instanceof FormFlushError))
    return {
      message:
        error instanceof Error ? error.message : t('formEditor.saveFailed'),
    };
  return match(error.failure)
    .returnType<FormWriteFailure>()
    .with({ kind: 'not-ready' }, () => ({
      message: t('formEditor.notOpenYet'),
    }))
    .with({ kind: 'offline' }, () => ({
      message: t('formEditor.offlineKept'),
    }))
    .with({ kind: 'unsaved' }, () => ({
      message: t('formEditor.unsavedKept'),
    }))
    .with({ kind: 'storage' }, () => ({
      message: t('formEditor.unstored'),
    }))
    .with({ kind: 'publication' }, ({ message }) => ({
      message: t('formEditor.lastValidVersion', { problem: message }),
      refusal: 'invalid-layout',
    }))
    .with({ kind: 'publish-failed' }, () => ({
      message: t('formEditor.publishFailed'),
    }))
    .exhaustive(() => ({ message: t('formEditor.saveFailed') }));
}

/** The form's shared layout for an editor; call under the editor's owner. */
export function createFormLayoutCollaboration(
  formId: string,
  userId: string | undefined
): FormLayoutCollaboration {
  let token: string | undefined;
  const session = createFormCollaborationSession({
    formId,
    userId,
    initialize: async () => {
      await collaborate(formId);
      // Editors only: the surface token checks the form's own access.
      token = await getCollabSurfaceToken(formId);
      if (!token) throw new Error(t('formEditor.sessionRefused'));
    },
    publish: async () => {
      const published = await collaborate(formId);
      return { publicationError: publicationMessage(published) };
    },
    connect: () => {
      if (!token) throw new Error(t('formEditor.sessionRefused'));
      return createCollabSurfaceSource(
        formId,
        token,
        () => getCollabSurfaceToken(formId),
        userId
      );
    },
  });
  const layout = createMemo(() => {
    const document = session.layout();
    return document && toFormLayout(document);
  });
  return {
    status: session.state,
    layout,
    save: () =>
      match(session.save())
        .returnType<FormLayoutSave>()
        .with({ kind: 'unsaved', reason: 'storage' }, () => 'unstored')
        .with({ kind: 'unsaved', reason: 'undelivered' }, () => 'unsaved')
        .with({ kind: 'saving' }, () => 'saving')
        .with({ kind: 'saved' }, () => 'saved')
        .exhaustive(() => 'unsaved'),
    connection: session.connection,
    apply: (previous, next) =>
      session.apply(toLayoutDocument(previous), toLayoutDocument(next)),
    flush: () => ResultAsync.fromPromise(session.flush(), flushFailureOf),
    publicationError: session.publicationError,
    peers: session.peers,
    select: session.setSelection,
  };
}
