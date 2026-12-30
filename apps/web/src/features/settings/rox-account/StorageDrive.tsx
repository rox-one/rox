import { formatLocale, t } from '@app/lib/i18n';
import { fireAndForget } from '@core/util/fireAndForget';
import { Button } from '@ui';
import { Skeleton } from '@ui/components/Skeleton';
import { createMemo, createSignal, For, Show } from 'solid-js';
import {
  SettingsCard,
  SettingsPage,
  SettingsRow,
  SettingsSection,
} from '../primitives';
import {
  useAccountScope,
  useScopedDraft,
  useScopedQuery,
} from './AccountScopeContext';
import { tellChangeFailed } from './change-failed';
import { QueryNotice } from './QueryNotice';
import { StorageMeter } from './StorageMeter';
import { formatSecurityDate } from './session-display';
import type { StoragePersonalSnapshot } from './types';
import { formatBytes } from './types';

/** Decimal, like the plan quotas and `formatBytes`. */
const GB = 1_000_000_000;
/** The most the service takes: a whole personal disk. */
const MAX_SHARE_GB = 1000;

export function StorageDrive() {
  const scope = useAccountScope();
  const isPersonalScope = () => scope.scopeKind() === 'personal';

  const query = useScopedQuery<StoragePersonalSnapshot>(
    () => 'storage-personal',
    (ctx) => scope.client().fetchStorage(ctx),
    { enabled: isPersonalScope }
  );

  const [shareDraft, setShareDraft] = useScopedDraft<number | undefined>(
    () => undefined
  );
  const [simulateLeave, setSimulateLeave] = useScopedDraft(() => false);
  const [busy, setBusy] = createSignal(false);

  /** The saved share stays exact to the byte until the person edits it. */
  const shareBytes = () => {
    const draft = shareDraft();
    return draft === undefined
      ? (query.data()?.consentedCapBytes ?? 0)
      : Math.round(draft * GB);
  };

  const projectedDeficitBytes = createMemo(() => {
    const loaded = query.data();
    if (!loaded) return 0;
    const effectiveMyShare = simulateLeave() ? 0 : shareBytes();
    const projectedPool =
      loaded.teamBaseQuotaBytes +
      loaded.teamOtherMembersContributionBytes +
      effectiveMyShare;
    return Math.max(0, loaded.teamCurrentUsedBytes - projectedPool);
  });

  const handleSaveContribution = async () => {
    if (busy()) return;
    setBusy(true);
    const req = scope.beginScopedRequest();
    try {
      const updated = await scope
        .client()
        .updateStorageContribution(req.context, shareBytes());
      if (!req.context.signal.aborted && scope.scopeEpoch() === req.epoch) {
        query.mutateLocal(updated);
        setShareDraft(undefined);
        setSimulateLeave(false);
      }
    } catch {
      tellChangeFailed(req.context.signal);
    } finally {
      req.finish();
      setBusy(false);
    }
  };

  const handleEmptyTrash = async () => {
    if (busy()) return;
    setBusy(true);
    const req = scope.beginScopedRequest();
    try {
      const updated = await scope.client().emptyTrash(req.context);
      if (!req.context.signal.aborted && scope.scopeEpoch() === req.epoch) {
        query.mutateLocal(updated);
      }
    } catch {
      tellChangeFailed(req.context.signal);
    } finally {
      req.finish();
      setBusy(false);
    }
  };

  return (
    <SettingsPage
      title={t('roxAccount.storageTitle')}
      description={t('roxAccount.storageDescription')}
    >
      <Show
        when={isPersonalScope()}
        fallback={
          <SettingsCard>
            <div class="p-4 text-sm text-ink-muted">
              {t('roxAccount.storagePersonalOnlyNotice')}
            </div>
          </SettingsCard>
        }
      >
        <Show when={query.loading()}>
          <Skeleton.Root label={t('roxAccount.statusLoading')}>
            <Skeleton.Line size="title" width="1/3" />
            <Skeleton.Line size="base" />
            <Skeleton.Line size="base" width="4/5" />
          </Skeleton.Root>
        </Show>
        <Show when={query.error()}>
          {(error) => <QueryNotice error={error()} onRetry={query.refetch} />}
        </Show>

        <Show when={query.data()}>
          {(data) => (
            <>
              <SettingsSection
                title={t('roxAccount.storagePersonalSection')}
                description={
                  data().pilotPoolNote
                    ? t('roxAccount.overviewStoragePilotNote')
                    : undefined
                }
              >
                <SettingsCard>
                  <StorageMeter
                    quotaBytes={data().quotaBytes}
                    usedPersonalBytes={data().usedPersonalBytes}
                    teamUsedBytes={data().teamUsedFromMyShareBytes}
                    freeBytes={data().freeBytes}
                  />
                  <SettingsRow label={t('roxAccount.storageTrash')}>
                    <span class="text-sm text-ink-muted">
                      {formatBytes(data().trashBytes, formatLocale())}
                    </span>
                  </SettingsRow>
                  <SettingsRow label={t('roxAccount.storageUploadReserve')}>
                    <span class="text-sm text-ink-muted">
                      {formatBytes(data().uploadReserveBytes, formatLocale())}
                    </span>
                  </SettingsRow>
                </SettingsCard>
              </SettingsSection>

              <Show when={scope.activeTeam() || data().consentedCapBytes > 0}>
                <SettingsSection
                  title={t('roxAccount.storageContributionSection')}
                  description={t('roxAccount.storageContributionDesc')}
                >
                  <SettingsCard>
                    <SettingsRow
                      stackOnNarrow
                      label={t('roxAccount.storageContributionLabel')}
                    >
                      <div class="flex flex-wrap items-center gap-2">
                        <input
                          type="number"
                          min={0}
                          max={MAX_SHARE_GB}
                          aria-label={t('roxAccount.storageContributionLabel')}
                          class="settings-input w-28"
                          step="any"
                          value={
                            shareDraft() ??
                            Number((shareBytes() / GB).toFixed(2))
                          }
                          onInput={(event) => {
                            setSimulateLeave(false);
                            const typed =
                              Number(event.currentTarget.value) || 0;
                            const share = Math.min(
                              MAX_SHARE_GB,
                              Math.max(0, typed)
                            );
                            setShareDraft(share);
                            // An unchanged draft would leave the typed number.
                            if (share !== typed) {
                              event.currentTarget.value = String(share);
                            }
                          }}
                        />
                        <span class="text-sm text-ink-muted">
                          {t('roxAccount.storageGigabytes')}
                        </span>
                        <Button
                          variant="primary"
                          size="sm"
                          disabled={busy()}
                          onClick={() =>
                            fireAndForget(
                              handleSaveContribution(),
                              'rox-storage-contribution'
                            )
                          }
                        >
                          {t('roxAccount.storageSaveContribution')}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setSimulateLeave((prev) => !prev)}
                        >
                          {t('roxAccount.storageSimulateLeave')}
                        </Button>
                      </div>
                    </SettingsRow>
                    <div
                      role="status"
                      class={
                        projectedDeficitBytes() > 0
                          ? 'bg-alert-bg px-4 py-2.5 text-sm text-alert-ink'
                          : 'px-4 py-2.5 text-sm text-ink-muted'
                      }
                    >
                      <span class="font-medium">
                        {t('roxAccount.storageContributionPreviewTitle')}:{' '}
                      </span>
                      {projectedDeficitBytes() > 0
                        ? t('roxAccount.storageContributionPreviewDeficit', {
                            deficit: formatBytes(
                              projectedDeficitBytes(),
                              formatLocale()
                            ),
                          })
                        : t('roxAccount.storageContributionPreviewSafe')}
                    </div>
                  </SettingsCard>
                </SettingsSection>
              </Show>

              <SettingsSection title={t('roxAccount.storageLargeFilesSection')}>
                <SettingsCard>
                  <For
                    each={data().largeFiles}
                    fallback={
                      <SettingsRow
                        label={t('roxAccount.storageLargeFilesEmpty')}
                        muted
                      />
                    }
                  >
                    {(file) => (
                      <SettingsRow
                        label={file.name}
                        description={formatSecurityDate(file.updatedAt)}
                      >
                        <span class="text-sm text-ink-muted">
                          {formatBytes(file.sizeBytes, formatLocale())}
                        </span>
                      </SettingsRow>
                    )}
                  </For>
                </SettingsCard>
              </SettingsSection>

              <SettingsSection title={t('roxAccount.storageTrashSection')}>
                <SettingsCard>
                  <SettingsRow
                    label={t('roxAccount.storageTrash')}
                    description={formatBytes(data().trashBytes, formatLocale())}
                  >
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={busy() || data().trashBytes === 0}
                      onClick={() =>
                        fireAndForget(handleEmptyTrash(), 'rox-empty-trash')
                      }
                    >
                      {t('roxAccount.storageEmptyTrash')}
                    </Button>
                  </SettingsRow>
                </SettingsCard>
              </SettingsSection>
            </>
          )}
        </Show>
      </Show>
    </SettingsPage>
  );
}
