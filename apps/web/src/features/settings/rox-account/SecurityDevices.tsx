import { ConnectDeviceSettings } from '@app/features/device-sign-in/connect-device-settings';
import { t } from '@app/lib/i18n';
import { fireAndForget } from '@core/util/fireAndForget';
import DeviceIcon from '@icon/system/regular/device-mobile-speaker.svg';
import KeyIcon from '@icon/system/regular/key.svg';
import LaptopIcon from '@icon/system/regular/laptop.svg';
import ShieldIcon from '@icon/system/regular/shield-check.svg';
import WarningIcon from '@icon/system/regular/warning.svg';
import { Button, cn } from '@ui';
import { Skeleton } from '@ui/components/Skeleton';
import { createSignal, For, Show } from 'solid-js';
import {
  IntegrationRow,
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
import type { ScopeRequestContext } from './api';
import { tellChangeFailed } from './change-failed';
import { QueryNotice } from './QueryNotice';
import {
  formatSecurityDate,
  isComputerSession,
  sessionDescription,
  sessionTitle,
} from './session-display';
import type { ActiveSessionItem, SecurityDevicesSnapshot } from './types';

/** The one-line verdict on the account's protection, before the details. */
function ProtectionSummary(props: { passkeys: number; sessions: number }) {
  const ready = () => props.passkeys >= 2;
  return (
    <SettingsCard>
      <div class="flex items-center gap-4 px-4 py-5">
        <span
          class={cn(
            'flex size-14 shrink-0 items-center justify-center rounded-2xl',
            ready()
              ? 'bg-success-bg text-success-ink'
              : 'bg-warning-bg text-warning-ink'
          )}
        >
          <Show when={ready()} fallback={<WarningIcon class="size-7" />}>
            <ShieldIcon class="size-7" />
          </Show>
        </span>
        <div class="flex min-w-0 flex-col gap-1">
          <p class="text-lg/snug font-medium text-ink">
            {ready()
              ? t('roxAccount.securityRecoveryReady')
              : t('roxAccount.securityRecoveryNeedsBackup')}
          </p>
          <p class="text-sm leading-relaxed text-ink-muted">
            {ready()
              ? t('roxAccount.securityRecoveryReadyDesc')
              : t('roxAccount.securityRecoveryDesc')}
          </p>
          <p class="flex flex-wrap gap-x-4 text-sm text-ink-muted tabular-nums">
            <span>
              {t('roxAccount.securityPasskeyCount', { count: props.passkeys })}
            </span>
            <span>
              {t('roxAccount.securitySessionCount', { count: props.sessions })}
            </span>
          </p>
        </div>
      </div>
    </SettingsCard>
  );
}

export function SecurityDevices() {
  const scope = useAccountScope();
  const query = useScopedQuery<SecurityDevicesSnapshot>(
    () => 'security-devices',
    (ctx) => scope.client().fetchSecurityDevices(ctx)
  );

  const [newPasskeyName, setNewPasskeyName] = useScopedDraft(() => '');
  const [renamingId, setRenamingId] = useScopedDraft<string | null>(() => null);
  const [renameDraft, setRenameDraft] = useScopedDraft(() => '');
  const [busy, setBusy] = createSignal(false);
  const [addFailed, setAddFailed] = useScopedDraft(() => false);
  const [endFailed, setEndFailed] = useScopedDraft(() => false);

  const handleAddPasskey = async () => {
    const label = newPasskeyName().trim() || 'Backup Passkey';
    if (busy()) return;
    const current = query.data();
    if (!current?.externalSignInEmail) {
      setAddFailed(true);
      return;
    }
    setBusy(true);
    setAddFailed(false);
    const req = scope.beginScopedRequest();
    const isCurrent = () =>
      !req.context.signal.aborted && scope.scopeEpoch() === req.epoch;
    try {
      const updated = await scope
        .client()
        .addPasskey(req.context, label, current.externalSignInEmail);
      if (isCurrent()) {
        if (updated.accountId !== current.accountId) {
          throw new Error('Security account changed');
        }
        query.mutateLocal(updated);
        setNewPasskeyName('');
      }
    } catch {
      if (isCurrent()) {
        setAddFailed(true);
        query.refetch();
      }
    } finally {
      req.finish();
      setBusy(false);
    }
  };

  const handleRenamePasskey = async (passkeyId: string) => {
    const next = renameDraft().trim();
    if (!next || busy()) return;
    setBusy(true);
    const req = scope.beginScopedRequest();
    try {
      await scope.client().renamePasskey(req.context, passkeyId, next);
      const current = query.data();
      if (
        current &&
        !req.context.signal.aborted &&
        scope.scopeEpoch() === req.epoch
      ) {
        query.mutateLocal({
          ...current,
          passkeys: current.passkeys.map((pk) =>
            pk.id === passkeyId ? { ...pk, name: next } : pk
          ),
        });
        setRenamingId(null);
        setRenameDraft('');
      }
    } catch {
      tellChangeFailed(req.context.signal);
    } finally {
      req.finish();
      setBusy(false);
    }
  };

  const handleRevokePasskey = async (passkeyId: string) => {
    const current = query.data();
    if (!current || current.passkeys.length <= 1 || busy()) return;
    setBusy(true);
    const req = scope.beginScopedRequest();
    try {
      await scope.client().revokePasskey(req.context, passkeyId);
      if (!req.context.signal.aborted && scope.scopeEpoch() === req.epoch) {
        query.mutateLocal({
          ...current,
          passkeys: current.passkeys.filter((pk) => pk.id !== passkeyId),
        });
      }
    } catch {
      tellChangeFailed(req.context.signal);
      if (!req.context.signal.aborted) query.refetch();
    } finally {
      req.finish();
      setBusy(false);
    }
  };

  /** Ends sessions with `end`, then keeps those `stays` names in the list. */
  const endSessions = async (
    end: (context: ScopeRequestContext) => Promise<void>,
    stays: (session: ActiveSessionItem) => boolean
  ) => {
    const current = query.data();
    if (!current || busy()) return;
    setBusy(true);
    setEndFailed(false);
    const req = scope.beginScopedRequest();
    const isCurrent = () =>
      !req.context.signal.aborted && scope.scopeEpoch() === req.epoch;
    try {
      await end(req.context);
      if (isCurrent()) {
        query.mutateLocal({
          ...current,
          sessions: current.sessions.filter(stays),
        });
      }
    } catch {
      if (isCurrent()) {
        setEndFailed(true);
        query.refetch();
      }
    } finally {
      req.finish();
      setBusy(false);
    }
  };

  const handleRevokeSession = (sessionId: string) =>
    endSessions(
      (context) => scope.client().revokeSession(context, sessionId),
      (session) => session.id !== sessionId
    );

  const handleRevokeOtherSessions = () =>
    endSessions(
      (context) => scope.client().revokeOtherSessions(context),
      (session) => session.current
    );

  return (
    <SettingsPage
      title={t('roxAccount.securityTitle')}
      description={t('roxAccount.securityDescription')}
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
        {(data) => {
          const isLastPasskey = () => data().passkeys.length <= 1;

          return (
            <>
              <ProtectionSummary
                passkeys={data().passkeys.length}
                sessions={data().sessions.length}
              />

              <ConnectDeviceSettings onConnected={query.refetch} />

              <SettingsSection title={t('roxAccount.securitySignInSection')}>
                <SettingsCard>
                  <SettingsRow
                    label={t('roxAccount.securitySignInEmailLabel')}
                    description={t('roxAccount.securitySignInEmailDesc')}
                  >
                    <span class="ph-no-capture text-sm font-medium text-ink">
                      {data().externalSignInEmail}
                    </span>
                  </SettingsRow>
                </SettingsCard>
              </SettingsSection>

              <SettingsSection title={t('roxAccount.securityPasskeysSection')}>
                <SettingsCard>
                  <SettingsRow
                    stackOnNarrow
                    label={t('roxAccount.securityAddPasskey')}
                  >
                    <div class="flex min-w-0 flex-wrap items-center gap-2">
                      <input
                        type="text"
                        aria-label={t('roxAccount.securityAddPasskey')}
                        placeholder="MacBook Touch ID"
                        class="settings-input w-52 max-w-full"
                        value={newPasskeyName()}
                        onInput={(event) =>
                          setNewPasskeyName(event.currentTarget.value)
                        }
                      />
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={busy()}
                        onClick={() =>
                          fireAndForget(handleAddPasskey(), 'rox-add-passkey')
                        }
                      >
                        {t('roxAccount.securityAddPasskey')}
                      </Button>
                    </div>
                  </SettingsRow>
                  <Show when={addFailed()}>
                    <p role="alert" class="px-4 py-2 text-sm text-ink">
                      {t('roxAccount.securityAddPasskeyFailed')}
                    </p>
                  </Show>

                  <For each={data().passkeys}>
                    {(passkey) => (
                      <IntegrationRow
                        icon={<KeyIcon class="size-5" />}
                        title={
                          <Show
                            when={renamingId() === passkey.id}
                            fallback={passkey.name}
                          >
                            <div class="flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                aria-label={t(
                                  'roxAccount.securityRenamePasskey'
                                )}
                                class="settings-input w-48 max-w-full"
                                value={renameDraft()}
                                onInput={(event) =>
                                  setRenameDraft(event.currentTarget.value)
                                }
                              />
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() =>
                                  fireAndForget(
                                    handleRenamePasskey(passkey.id),
                                    'rox-rename-passkey'
                                  )
                                }
                              >
                                {t('roxAccount.save')}
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setRenamingId(null);
                                  setRenameDraft('');
                                }}
                              >
                                {t('roxAccount.cancel')}
                              </Button>
                            </div>
                          </Show>
                        }
                        description={
                          passkey.lastUsedAt
                            ? t('roxAccount.securityPasskeyLastUsed', {
                                date: formatSecurityDate(passkey.lastUsedAt),
                              })
                            : t('roxAccount.securityPasskeyNeverUsed')
                        }
                      >
                        <div class="flex flex-wrap items-center gap-2">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setRenamingId(passkey.id);
                              setRenameDraft(passkey.name);
                            }}
                          >
                            {t('roxAccount.securityRenamePasskey')}
                          </Button>
                          <Button
                            variant="danger"
                            size="sm"
                            disabled={isLastPasskey() || busy()}
                            onClick={() =>
                              fireAndForget(
                                handleRevokePasskey(passkey.id),
                                'rox-revoke-passkey'
                              )
                            }
                          >
                            {t('roxAccount.securityRevokePasskey')}
                          </Button>
                        </div>
                      </IntegrationRow>
                    )}
                  </For>

                  <Show when={isLastPasskey()}>
                    <div
                      role="note"
                      class="border-t border-edge-muted px-4 py-2.5 text-xs text-ink-muted"
                    >
                      {t('roxAccount.securityLastPasskeyGuard')}
                    </div>
                  </Show>
                </SettingsCard>
              </SettingsSection>

              <SettingsSection
                title={t('roxAccount.securitySessionsSection')}
                description={t('roxAccount.securitySessionsDesc')}
                actions={
                  <Show
                    when={data().sessions.some((session) => !session.current)}
                  >
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={busy()}
                      onClick={() =>
                        fireAndForget(
                          handleRevokeOtherSessions(),
                          'rox-revoke-other-sessions'
                        )
                      }
                    >
                      {t('roxAccount.securityRevokeOtherSessions')}
                    </Button>
                  </Show>
                }
              >
                <SettingsCard>
                  <Show when={endFailed()}>
                    <p role="alert" class="px-4 py-2 text-sm text-ink">
                      {t('roxAccount.securityRevokeSessionFailed')}
                    </p>
                  </Show>
                  <Show when={data().sessionsUnavailable}>
                    <p role="note" class="px-4 py-2 text-sm text-ink-muted">
                      {t('roxAccount.securitySessionsUnavailable')}
                    </p>
                  </Show>
                  <For each={data().sessions}>
                    {(session) => (
                      <IntegrationRow
                        icon={
                          <Show
                            when={isComputerSession(sessionTitle(session))}
                            fallback={<DeviceIcon class="size-5" />}
                          >
                            <LaptopIcon class="size-5" />
                          </Show>
                        }
                        title={sessionTitle(session)}
                        description={sessionDescription(session)}
                      >
                        <Show
                          when={!session.current}
                          fallback={
                            <span class="rounded-full bg-success-bg px-2.5 py-1 text-xs font-medium text-success-ink">
                              {t('roxAccount.securitySessionCurrent')}
                            </span>
                          }
                        >
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={busy()}
                            onClick={() =>
                              fireAndForget(
                                handleRevokeSession(session.id),
                                'rox-revoke-session'
                              )
                            }
                          >
                            {t('roxAccount.securityRevokeSession')}
                          </Button>
                        </Show>
                      </IntegrationRow>
                    )}
                  </For>
                </SettingsCard>
              </SettingsSection>
            </>
          );
        }}
      </Show>
    </SettingsPage>
  );
}
