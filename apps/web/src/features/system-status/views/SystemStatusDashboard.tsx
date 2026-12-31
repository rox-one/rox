import { formatLocale, t } from '@app/lib/i18n';
import { SERVER_HOSTS } from '@core/constant/servers';
import { useEmail, useIsAuthenticated } from '@core/context/user';
import { idToDisplayName } from '@core/user/util';
import CopyIcon from '@phosphor/copy.svg';
import {
  type StatusUpdate,
  useCurrentSystemStatusQuery,
  useSetSystemStatusMutation,
  useSystemStatusHistoryQuery,
} from '@queries/system-status/status';
import { Button, ConfirmDialog, CopyButton, Tabs, TextField } from '@ui';
import { createSignal, For, type JSX, Match, Show, Switch } from 'solid-js';
import { match } from 'ts-pattern';
import { StatusBanner } from '../components/StatusBanner';
import {
  bannerStatus,
  MAX_MESSAGE_LENGTH,
  STATUS_LABELS,
  STATUS_LEVELS,
  type StatusLevel,
} from '../core/status';

const STAFF_EMAIL_DOMAIN = '@rox.one';

/**
 * Internal dashboard for setting the status banner every user sees. Reachable
 * at `/internal/status`; the auth service only accepts staff, this gate just
 * keeps everyone else from seeing an empty shell.
 */
export function SystemStatusDashboard() {
  const isAuthenticated = useIsAuthenticated();
  const email = useEmail();
  const isStaff = () =>
    email()?.toLowerCase().endsWith(STAFF_EMAIL_DOMAIN) ?? false;

  return (
    <div class="size-full overflow-y-auto bg-surface font-sans text-ink">
      <div class="mx-auto flex w-full max-w-4xl flex-col gap-8 px-4 py-10 touch:pt-[calc(var(--mobile-content-inset-top,0px)+1.5rem)] sm:px-6">
        <header class="flex flex-col gap-1">
          <h1 class="text-xl font-semibold tracking-tight">
            {t('statusAndImport.systemStatus')}
          </h1>
          <p class="text-sm text-ink-muted">{t('statusAndImport.intro')}</p>
        </header>

        <Switch>
          <Match when={isAuthenticated() === false}>
            <Gate body={t('statusAndImport.logIn')} />
          </Match>
          <Match when={isAuthenticated() === true && !isStaff()}>
            <Gate body={t('statusAndImport.onlyStaff')} />
          </Match>
          <Match when={isAuthenticated() === true && isStaff()}>
            <CurrentStatus />
            <SetStatusForm />
            <History />
            <ApiDocs />
          </Match>
        </Switch>
      </div>
    </div>
  );
}

function Gate(props: { body: string }) {
  return (
    <div class="flex flex-col gap-1 rounded-xl border border-(color:--card-line,var(--color-edge)) bg-card-fill p-6">
      <h2 class="text-base font-semibold">{t('statusAndImport.staffOnly')}</h2>
      <p class="text-sm text-ink-muted">{props.body}</p>
    </div>
  );
}

function Section(props: { title: string; children: JSX.Element }) {
  return (
    <section class="flex flex-col gap-3">
      <h2 class="text-base font-semibold">{props.title}</h2>
      {props.children}
    </section>
  );
}

function CurrentStatus() {
  const query = useCurrentSystemStatusQuery();
  const banner = () =>
    !query.isPending && query.data ? bannerStatus(query.data) : undefined;

  return (
    <Section title={t('statusAndImport.currentStatus')}>
      <Switch>
        <Match when={query.isPending}>
          <p class="text-sm text-ink-muted">{t('statusAndImport.loading')}</p>
        </Match>
        <Match when={query.isError && !query.data}>
          <p class="text-sm text-failure">
            {t('statusAndImport.currentFailed')}
          </p>
        </Match>
        <Match when={banner()}>
          {(status) => (
            <StatusBanner
              {...status()}
              class="rounded-lg border touch:pt-1.5"
            />
          )}
        </Match>
        <Match when={query.data}>
          <p class="rounded-lg border border-success/20 bg-success-bg px-4 py-2 text-sm text-success-ink">
            {t('statusAndImport.noBanner')}
          </p>
        </Match>
      </Switch>
    </Section>
  );
}

function SetStatusForm() {
  const [level, setLevel] = createSignal<StatusLevel>('degraded');
  const [message, setMessage] = createSignal('');
  const [confirming, setConfirming] = createSignal(false);
  const setStatus = useSetSystemStatusMutation();

  const trimmed = () => message().trim();
  const needsMessage = () => level() !== 'operational';
  const canSubmit = () =>
    !setStatus.isPending &&
    (!needsMessage() ||
      (trimmed().length > 0 && trimmed().length <= MAX_MESSAGE_LENGTH));

  const publish = () => {
    const status = match(level())
      .with('operational', () => ({ status: 'operational' as const }))
      .with('degraded', 'major_outage', (status) => ({
        status,
        message: trimmed(),
      }))
      .exhaustive();
    setStatus.mutate(status, {
      onSuccess: () => setMessage(''),
    });
  };

  return (
    <Section title={t('statusAndImport.setStatus')}>
      <form
        class="flex flex-col gap-4 rounded-xl border border-(color:--card-line,var(--color-edge)) bg-card-fill p-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (canSubmit()) setConfirming(true);
        }}
      >
        <Tabs
          aria-label={t('statusAndImport.status')}
          value={level()}
          onChange={setLevel}
          options={STATUS_LEVELS.map((value) => ({
            value,
            label: STATUS_LABELS[value],
          }))}
        />
        <Show when={needsMessage()}>
          <TextField value={message()} onChange={setMessage} required>
            <TextField.Label>{t('statusAndImport.message')}</TextField.Label>
            <TextField.TextArea
              autoResize
              maxLength={MAX_MESSAGE_LENGTH}
              placeholder={t('statusAndImport.messageExample')}
            />
            <TextField.Description>
              {t('statusAndImport.messageLength', {
                count: trimmed().length,
                max: MAX_MESSAGE_LENGTH,
              })}
            </TextField.Description>
          </TextField>
          <Show when={trimmed()}>
            <div class="flex flex-col gap-1.5">
              <span class="text-xs font-medium text-ink-muted">
                {t('statusAndImport.preview')}
              </span>
              <StatusBanner
                level={level() === 'major_outage' ? 'major_outage' : 'degraded'}
                message={trimmed()}
                class="rounded-lg border touch:pt-1.5"
              />
            </div>
          </Show>
        </Show>
        <div class="flex justify-end">
          <Button
            variant="primary"
            size="lg"
            type="submit"
            disabled={!canSubmit()}
          >
            {setStatus.isPending
              ? t('statusAndImport.publishing')
              : t('statusAndImport.publish')}
          </Button>
        </div>
      </form>
      <ConfirmDialog
        open={confirming()}
        onOpenChange={setConfirming}
        title={t('statusAndImport.setAsk', { status: STATUS_LABELS[level()] })}
        body={
          needsMessage()
            ? t('statusAndImport.willShow')
            : t('statusAndImport.willHide')
        }
        confirmLabel={t('statusAndImport.publish')}
        tone={level() === 'major_outage' ? 'danger' : 'default'}
        onConfirm={publish}
      />
    </Section>
  );
}

const formatDateTime = (value: string) =>
  new Date(value).toLocaleString(formatLocale(), {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

function History() {
  const query = useSystemStatusHistoryQuery();
  const updates = (): StatusUpdate[] =>
    !query.isPending && query.data ? query.data : [];

  return (
    <Section title={t('statusAndImport.history')}>
      <Switch>
        <Match when={query.isPending}>
          <p class="text-sm text-ink-muted">{t('statusAndImport.loading')}</p>
        </Match>
        <Match when={query.isError && !query.data}>
          <p class="text-sm text-failure">
            {t('statusAndImport.historyFailed')}
          </p>
        </Match>
        <Match when={updates().length === 0}>
          <p class="rounded-xl border border-dashed border-edge px-4 py-6 text-center text-sm text-ink-muted">
            {t('statusAndImport.noHistory')}
          </p>
        </Match>
        <Match when={updates().length > 0}>
          <ul class="flex flex-col divide-y divide-edge-muted rounded-xl border border-(color:--card-line,var(--color-edge)) bg-card-fill">
            <For each={updates()}>
              {(update) => (
                <li class="flex flex-col gap-1 px-4 py-3 text-sm">
                  <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span class="font-medium">
                      {STATUS_LABELS[update.status]}
                    </span>
                    <span class="text-xs text-ink-muted">
                      {formatDateTime(update.createdAt)} ·{' '}
                      {idToDisplayName(update.userId)}
                    </span>
                  </div>
                  <Show when={'message' in update ? update.message : undefined}>
                    {(text) => <p class="text-ink-muted">{text()}</p>}
                  </Show>
                </li>
              )}
            </For>
          </ul>
        </Match>
      </Switch>
    </Section>
  );
}

function ApiDocs() {
  const endpoint = `${SERVER_HOSTS['auth-service']}/system-status`;
  const example = () =>
    [
      `curl -X POST ${endpoint} \\`,
      `  -H 'x-rox-user-api-key: <your API key>' \\`,
      `  -H 'content-type: application/json' \\`,
      `  -d '{"status": "degraded", "message": "Search is slow to update."}'`,
    ].join('\n');

  return (
    <Section title="API">
      <div class="flex flex-col gap-3 text-sm text-ink-muted">
        <p>
          {t('statusAndImport.apiIntro')} <code>status</code>:{' '}
          <code>operational</code>, <code>degraded</code>,{' '}
          <code>major_outage</code>.{' '}
          {t('statusAndImport.apiMessage', { max: String(MAX_MESSAGE_LENGTH) })}{' '}
          <code>message</code>. {t('statusAndImport.apiRead')}{' '}
          <code>GET {endpoint}</code>. {t('statusAndImport.apiHistory')}{' '}
          <code>GET {endpoint}/history</code>.
        </p>
        <div class="relative">
          <pre class="overflow-x-auto rounded-lg border border-(color:--card-line,var(--color-edge)) bg-card-fill mercury:bg-ink/[0.03] p-3 pr-12 text-xs text-ink">
            {example()}
          </pre>
          <CopyButton
            variant="ghost"
            size="sm"
            class="absolute top-2 right-2"
            aria-label={t('statusAndImport.copyExample')}
            onClick={() => navigator.clipboard.writeText(example())}
            icon={<CopyIcon class="size-4" />}
          ></CopyButton>
        </div>
      </div>
    </Section>
  );
}
