import { t } from '@app/lib/i18n';
import { toast } from '@core/component/Toast/Toast';
import { fireAndForget } from '@core/util/fireAndForget';
import { throwOnErr } from '@core/util/result';
import { openExternalUrl } from '@core/util/url';
import {
  type ICloudCollection,
  type ICloudConnection,
  icloudCalendarClient,
} from '@service-email/icloud-calendar';
import { queryOptions, useQuery, useQueryClient } from '@tanstack/solid-query';
import { Button, ToggleSwitch } from '@ui';
import { createEffect, createSignal, For, on, onCleanup, Show } from 'solid-js';
import {
  SettingsCard,
  SettingsRow,
  SettingsSection,
} from '../../settings/primitives';
import {
  icloudKey,
  useICloudConnectionQueries,
} from '../hooks/use-icloud-events';
import { ICloudWriteDialog, type ICloudWriteTarget } from './ICloudWriteDialog';

function calendarCollectionsOptions(
  userId: string | undefined,
  id: string,
  generation: number,
  active: boolean
) {
  return queryOptions({
    queryKey: [...icloudKey(userId), 'calendars', id, generation],
    enabled: userId !== undefined && active,
    queryFn: ({ signal }) =>
      throwOnErr(() => icloudCalendarClient.calendars(id, generation, signal)),
    refetchInterval: 30_000,
    retry: false,
  });
}

function CollectionRows(props: {
  connection: ICloudConnection;
  userId: string | undefined;
  refresh: () => void;
  writesEnabled: boolean;
}) {
  const [busy, setBusy] = createSignal<string | null>(null);
  const [createTarget, setCreateTarget] =
    createSignal<ICloudWriteTarget | null>(null);
  const query = useQuery(() =>
    calendarCollectionsOptions(
      props.userId,
      props.connection.id,
      props.connection.generation,
      props.connection.status === 'active'
    )
  );
  const createAllowed = () => {
    const target = createTarget();
    return (
      props.writesEnabled &&
      props.connection.status === 'active' &&
      target?.kind === 'create' &&
      query.data?.calendars.some(
        (c) =>
          c.id === target.collectionId && c.selected && c.canCreate === true
      ) === true
    );
  };
  const run = async (
    item: ICloudCollection,
    action: () => Promise<unknown>
  ) => {
    if (busy()) return;
    setBusy(item.id);
    try {
      await action();
      props.refresh();
    } catch {
      toast.failure(t('calendar.icloudSyncFailed'));
    } finally {
      setBusy(null);
    }
  };
  return (
    <Show when={props.connection.status === 'active'}>
      <Show when={query.isPending}>
        <p class="px-4 py-2 text-sm text-ink-muted">
          {t('calendar.icloudLoading')}
        </p>
      </Show>
      <Show when={query.isError}>
        <SettingsRow label={t('calendar.icloudUnavailable')}>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => fireAndForget(query.refetch(), 'calendar')}
          >
            {t('calendar.icloudRetry')}
          </Button>
        </SettingsRow>
      </Show>
      <Show when={query.isSuccess && query.data.calendars.length === 0}>
        <p class="px-4 py-2 text-sm text-ink-muted">
          {t('calendar.icloudNoCalendars')}
        </p>
      </Show>
      <For each={query.data?.calendars ?? []}>
        {(item) => (
          <SettingsRow
            label={item.displayName}
            target="iCloud calendar"
            class="ph-no-capture"
            description={
              item.selected && !item.lastSyncedAt
                ? t('calendar.icloudPending')
                : item.selected && item.reconcilePending
                  ? t('calendar.icloudPartial')
                  : t('calendar.icloudPrivate')
            }
          >
            <div class="flex items-center gap-2">
              <Show
                when={
                  item.selected &&
                  item.canCreate === true &&
                  props.writesEnabled
                }
              >
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    setCreateTarget({
                      kind: 'create',
                      connectionId: props.connection.id,
                      collectionId: item.id,
                      generation: props.connection.generation,
                      calendarName: item.displayName,
                    })
                  }
                >
                  {t('calendar.icloudCreateEvent')}
                </Button>
              </Show>
              <Show when={item.selected}>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy() !== null}
                  onClick={() => {
                    const now = Date.now();
                    fireAndForget(
                      run(item, () =>
                        throwOnErr(() =>
                          icloudCalendarClient.sync(
                            props.connection.id,
                            item.id,
                            props.connection.generation,
                            new Date(now - 90 * 86_400_000).toISOString(),
                            new Date(now + 180 * 86_400_000).toISOString()
                          )
                        )
                      ),
                      'calendar'
                    );
                  }}
                >
                  {t('calendar.icloudSyncNow')}
                </Button>
              </Show>
              <ToggleSwitch
                size="md"
                label={item.displayName}
                labelClass="sr-only"
                checked={item.selected}
                disabled={busy() !== null}
                onChange={(selected) =>
                  fireAndForget(
                    run(item, () =>
                      throwOnErr(() =>
                        icloudCalendarClient.select(
                          props.connection.id,
                          item.id,
                          props.connection.generation,
                          selected
                        )
                      )
                    ),
                    'calendar'
                  )
                }
              />
            </div>
          </SettingsRow>
        )}
      </For>
      <ICloudWriteDialog
        target={createTarget()}
        enabled={createAllowed() === true}
        onClose={() => setCreateTarget(null)}
      />
    </Show>
  );
}

/** Independent iCloud settings. Passwords never enter TanStack mutation cache. */
export function ICloudCalendarSettings() {
  const { userId, availability, connections } = useICloudConnectionQueries();
  const client = useQueryClient();
  const [editing, setEditing] = createSignal<ICloudConnection | 'new' | null>(
    null
  );
  const [confirmDisconnect, setConfirmDisconnect] =
    createSignal<ICloudConnection | null>(null);
  const [login, setLogin] = createSignal('');
  const [password, setPassword] = createSignal('');
  const [busy, setBusy] = createSignal(false);
  let request: AbortController | undefined;
  onCleanup(() => {
    request?.abort();
    setPassword('');
  });
  createEffect(
    on(
      userId,
      () => {
        request?.abort();
        request = undefined;
        setPassword('');
        setLogin('');
        setEditing(null);
        setConfirmDisconnect(null);
        setBusy(false);
      },
      { defer: true }
    )
  );
  const refresh = () => {
    client.invalidateQueries({ queryKey: icloudKey(userId()) });
  };
  const open = (connection: ICloudConnection | 'new') => {
    setEditing(connection);
    setLogin(connection === 'new' ? '' : connection.login);
    setPassword('');
  };
  const cancel = () => {
    request?.abort();
    setPassword('');
    setEditing(null);
  };
  const save = async () => {
    const target = editing();
    if (!target || busy() || !login().trim() || !password()) return;
    const secret = password();
    const account = login().trim();
    setPassword('');
    setBusy(true);
    const controller = new AbortController();
    request = controller;
    try {
      if (target === 'new')
        await throwOnErr(() =>
          icloudCalendarClient.connect(account, secret, controller.signal)
        );
      else
        await throwOnErr(() =>
          icloudCalendarClient.reconnect(
            target.id,
            target.generation,
            account,
            secret,
            controller.signal
          )
        );
      if (controller.signal.aborted) return;
      setEditing(null);
      refresh();
      toast.success(t('calendar.icloudConnected'));
    } catch {
      if (!controller.signal.aborted) {
        refresh();
        toast.failure(t('calendar.icloudConnectFailed'));
      }
    } finally {
      if (request === controller) {
        setBusy(false);
        request = undefined;
      }
    }
  };
  const disconnect = async () => {
    const target = confirmDisconnect();
    if (!target || busy()) return;
    setBusy(true);
    try {
      await throwOnErr(() =>
        icloudCalendarClient.disconnect(target.id, target.generation)
      );
      setConfirmDisconnect(null);
      refresh();
    } catch {
      toast.failure(t('calendar.icloudUnavailable'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Show when={availability.data?.enabled === true}>
      <SettingsSection
        title={t('calendar.icloudTitle')}
        target="iCloud Calendar"
        description={t('calendar.icloudDescription')}
      >
        <SettingsCard>
          <SettingsRow
            label={t('calendar.icloudConnect')}
            description={t('calendar.icloudPasswordDescription')}
          >
            <Button
              size="sm"
              variant="primary"
              disabled={busy()}
              onClick={() => open('new')}
            >
              {t('calendar.icloudConnect')}
            </Button>
          </SettingsRow>
          <Show when={editing()}>
            <form
              class="ph-no-capture flex flex-col gap-3 p-4"
              onSubmit={(e) => {
                e.preventDefault();
                fireAndForget(save(), 'calendar');
              }}
            >
              <label class="flex flex-col gap-1 text-sm">
                {t('calendar.icloudAppleAccount')}
                <input
                  type="email"
                  autocomplete="off"
                  class="w-full rounded-md border border-edge bg-panel px-3 py-2 text-ink"
                  value={login()}
                  onInput={(e) => setLogin(e.currentTarget.value)}
                  disabled={busy() || editing() !== 'new'}
                  required
                />
              </label>
              <label class="flex flex-col gap-1 text-sm">
                {t('calendar.icloudAppPassword')}
                <input
                  type="password"
                  autocomplete="new-password"
                  class="w-full rounded-md border border-edge bg-panel px-3 py-2 text-ink"
                  value={password()}
                  onInput={(e) => setPassword(e.currentTarget.value)}
                  disabled={busy()}
                  required
                />
              </label>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() =>
                  openExternalUrl('https://support.apple.com/en-us/102654')
                }
              >
                {t('calendar.icloudPasswordHelp')}
              </Button>
              <div class="flex justify-end gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={cancel}
                >
                  {t('common.cancel')}
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  variant="primary"
                  disabled={busy() || !password()}
                >
                  {busy()
                    ? t('calendar.icloudLoading')
                    : t('calendar.icloudConnect')}
                </Button>
              </div>
            </form>
          </Show>
          <Show when={connections.isPending}>
            <p class="px-4 py-2 text-sm text-ink-muted">
              {t('calendar.icloudLoading')}
            </p>
          </Show>
          <Show when={connections.isError}>
            <SettingsRow label={t('calendar.icloudUnavailable')}>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => fireAndForget(connections.refetch(), 'calendar')}
              >
                {t('calendar.icloudRetry')}
              </Button>
            </SettingsRow>
          </Show>
          <For each={connections.data?.connections ?? []}>
            {(connection) => (
              <>
                <SettingsRow
                  label={connection.login}
                  target="iCloud connection"
                  class="ph-no-capture"
                  description={
                    connection.status === 'active'
                      ? t('calendar.icloudPrivate')
                      : connection.status === 'reauth_required'
                        ? t('calendar.icloudReauth')
                        : t('calendar.icloudDisconnected')
                  }
                >
                  <div class="flex items-center gap-2">
                    <Show when={connection.status === 'active'}>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy()}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await throwOnErr(() =>
                              icloudCalendarClient.discover(
                                connection.id,
                                connection.generation
                              )
                            );
                            refresh();
                          } catch {
                            toast.failure(t('calendar.icloudUnavailable'));
                          } finally {
                            setBusy(false);
                          }
                        }}
                      >
                        {t('calendar.icloudDiscover')}
                      </Button>
                    </Show>
                    <Show when={connection.status !== 'disconnected'}>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy()}
                        onClick={() => setConfirmDisconnect(connection)}
                      >
                        {t('calendar.icloudDisconnect')}
                      </Button>
                    </Show>
                    <Show when={connection.status !== 'active'}>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy()}
                        onClick={() => open(connection)}
                      >
                        {t('calendar.icloudReconnect')}
                      </Button>
                    </Show>
                  </div>
                </SettingsRow>
                <Show when={confirmDisconnect()?.id === connection.id}>
                  <div class="flex flex-col gap-2 px-4 py-3 text-sm text-ink">
                    <p>{t('calendar.icloudDisconnectConfirm')}</p>
                    <div class="flex justify-end gap-2">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setConfirmDisconnect(null)}
                      >
                        {t('common.cancel')}
                      </Button>
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={busy()}
                        onClick={() => fireAndForget(disconnect(), 'calendar')}
                      >
                        {t('calendar.icloudDisconnect')}
                      </Button>
                    </div>
                  </div>
                </Show>
                <CollectionRows
                  connection={connection}
                  userId={userId()}
                  refresh={refresh}
                  writesEnabled={availability.data?.writesEnabled === true}
                />
              </>
            )}
          </For>
        </SettingsCard>
      </SettingsSection>
    </Show>
  );
}
