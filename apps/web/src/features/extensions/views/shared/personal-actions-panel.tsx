import { t } from '@app/lib/i18n';
import { isCurrentQueryAccount } from '@queries/auth/account-scope';
import { useQueryAccount } from '@queries/auth/use-query-account';
import { Button } from '@ui';
import { createEffect, createSignal, For, onCleanup, Show } from 'solid-js';
import { personalActionClient, type PersonalAction } from '../../queries/personal-actions';

const example = JSON.stringify({ version: 'v1', fields: [{ name: 'id', value: { op: 'copy', path: ['id'] } }] }, null, 2);

/** Collapsed by default; only the selected personal profile may load its recipes. */
export function PersonalActionsPanel(props: { profileId: string }) {
  const [open, setOpen] = createSignal(false);
  return (
    <section class="rounded-2xl border border-edge-muted bg-surface p-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="text-sm font-semibold text-ink">{t('extensions.personalActionsTitle')}</h2>
        <Button type="button" size="sm" variant="secondary" aria-expanded={open()} onClick={() => setOpen(!open())}>
          {t(open() ? 'extensions.personalActionsClose' : 'extensions.personalActionsOpen')}
        </Button>
      </div>
      <p class="mt-1 text-xs text-ink-muted">{t('extensions.personalActionsSubtitle')}</p>
      <Show when={open()}><PersonalActionsEditor profileId={props.profileId} /></Show>
    </section>
  );
}

function PersonalActionsEditor(props: { profileId: string }) {
  const account = useQueryAccount();
  const client = personalActionClient();
  const [rows, setRows] = createSignal<PersonalAction[]>([]);
  const [ready, setReady] = createSignal(false);
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal(false);
  const [name, setName] = createSignal('');
  const [recipe, setRecipe] = createSignal(example);
  const [editing, setEditing] = createSignal<PersonalAction>();
  const [review, setReview] = createSignal<PersonalAction>();
  let request: AbortController | undefined;
  let disposed = false;

  function clearDraft() {
    setEditing(undefined);
    setReview(undefined);
    setName('');
    setRecipe(example);
  }
  async function refresh() {
    const viewer = account();
    const profile = props.profileId;
    request?.abort();
    const controller = new AbortController();
    request = controller;
    setBusy(true);
    setReady(false);
    setRows([]);
    setError(false);
    try {
      if (!viewer) return;
      const result = await client.list(profile, controller.signal);
      if (disposed || controller.signal.aborted || !isCurrentQueryAccount(viewer) || props.profileId !== profile) return;
      if (result.isErr()) { setError(true); return; }
      setRows(result.value);
      setReady(true);
    } catch {
      if (!disposed && !controller.signal.aborted && isCurrentQueryAccount(viewer)) setError(true);
    } finally {
      if (!disposed && request === controller) setBusy(false);
    }
  }

  createEffect(() => {
    account();
    props.profileId;
    clearDraft();
    void refresh();
  });
  onCleanup(() => { disposed = true; request?.abort(); });

  async function act(kind: 'save' | 'activate' | 'revoke', row?: PersonalAction) {
    if (!ready() || busy()) return;
    const viewer = account();
    if (!viewer || !isCurrentQueryAccount(viewer)) return;
    const profile = props.profileId;
    request?.abort();
    const controller = new AbortController();
    request = controller;
    setBusy(true);
    setError(false);
    try {
      const previous = editing();
      const content = { name: name(), recipe: recipe() };
      const result = kind === 'save'
        ? previous ? await client.edit(profile, previous, content, controller.signal) : await client.create(profile, content, controller.signal)
        : kind === 'activate' && row ? await client.activate(profile, row, controller.signal)
        : kind === 'revoke' && row ? await client.revoke(profile, row, controller.signal) : undefined;
      if (disposed || controller.signal.aborted || !isCurrentQueryAccount(viewer) || props.profileId !== profile) return;
      // Do not retain an actionable stale preview after an uncertain write.
      clearDraft();
      await refresh();
      if (!disposed && isCurrentQueryAccount(viewer) && (!result || result.isErr())) setError(true);
    } catch {
      if (!disposed && !controller.signal.aborted && isCurrentQueryAccount(viewer)) {
        clearDraft();
        await refresh();
        setError(true);
      }
    } finally {
      if (!disposed && request === controller) setBusy(false);
    }
  }

  const canSave = () => /^[a-zA-Z0-9 _-]{1,64}$/.test(name()) && name().trim().length > 0
    && new TextEncoder().encode(recipe()).length <= 8192;

  return (
    <div class="mt-4 flex flex-col gap-4">
      <Show when={error()}>
        <p role="alert" class="text-sm text-failure">{t('extensions.personalActionsError')}</p>
      </Show>
      <Show when={!ready() && !busy()}>
        <Button type="button" size="sm" variant="secondary" onClick={() => void refresh()}>
          {t('extensions.personalActionsReload')}
        </Button>
      </Show>
      <Show when={busy()}><p role="status" class="text-xs text-ink-muted">{t('extensions.loading')}</p></Show>
      <Show when={ready()}>
        <ul class="flex flex-col gap-3">
          <For each={rows()}>{(row) => (
            <li class="rounded-xl border border-edge-muted p-3">
              <p class="text-sm font-medium wrap-anywhere">{row.name}</p>
              <p class="text-xs text-ink-muted">
                {t(row.activated_at ? 'extensions.personalActionsApproved' : 'extensions.personalActionsInactive')}
                {' · '}{t('extensions.personalActionsVersion')} {row.version}
              </p>
              <div class="mt-2 flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="secondary" disabled={busy()} onClick={() => setReview(row)}>
                  {t('extensions.personalActionsReview')}
                </Button>
                <Button type="button" size="sm" variant="secondary" disabled={busy()} onClick={() => {
                  setReview(undefined); setEditing(row); setName(row.name); setRecipe(row.recipe);
                }}>{t('extensions.personalActionsEdit')}</Button>
                <Show when={row.activated_at}>
                  <Button type="button" size="sm" variant="secondary" disabled={busy()} onClick={() => void act('revoke', row)}>
                    {t('extensions.personalActionsRevoke')}
                  </Button>
                </Show>
              </div>
            </li>
          )}</For>
        </ul>
        <Show when={review()} keyed>{(row) => (
          <section aria-label={t('extensions.personalActionsReview')} class="rounded-xl border border-accent p-3 flex flex-col gap-2">
            <h3 class="font-medium text-sm">{row.name}</h3>
            <p class="text-xs text-ink-muted">{t('extensions.personalActionsVersion')} {row.version} · {t('extensions.personalActionsSchema')}</p>
            <pre class="whitespace-pre-wrap break-all text-xs p-2 rounded bg-surface-secondary ph-no-capture">{row.recipe}</pre>
            <p class="text-xs break-all">{t('extensions.personalActionsDigest')} {row.digest}</p>
            <p class="text-sm text-ink-muted">{t('extensions.personalActionsConsent')}</p>
            <div class="flex flex-wrap gap-2">
              <Show when={!row.activated_at}>
                <Button type="button" size="sm" disabled={busy()} onClick={() => void act('activate', row)}>
                  {t('extensions.personalActionsActivate')}
                </Button>
              </Show>
              <Button type="button" size="sm" variant="secondary" onClick={() => setReview(undefined)}>
                {t('extensions.personalActionsClose')}
              </Button>
            </div>
          </section>
        )}</Show>
        <section class="flex flex-col gap-2">
          <h3 class="text-sm font-medium">{t(editing() ? 'extensions.personalActionsEdit' : 'extensions.personalActionsCreate')}</h3>
          <label class="flex flex-col gap-1 text-xs">{t('extensions.personalActionsName')}
            <input maxLength={64} class="rounded-md border border-edge-muted bg-surface p-2 text-sm" value={name()} onInput={(e) => setName(e.currentTarget.value)} />
          </label>
          <label class="flex flex-col gap-1 text-xs">{t('extensions.personalActionsRecipe')}
            <textarea rows={9} class="rounded-md border border-edge-muted bg-surface p-2 font-mono text-xs ph-no-capture" value={recipe()} onInput={(e) => setRecipe(e.currentTarget.value)} />
          </label>
          <div class="flex gap-2">
            <Button type="button" size="sm" disabled={!canSave() || busy()} onClick={() => void act('save')}>{t('extensions.personalActionsSave')}</Button>
            <Show when={editing()}><Button type="button" size="sm" variant="secondary" onClick={clearDraft}>{t('extensions.personalActionsClose')}</Button></Show>
          </div>
        </section>
      </Show>
    </div>
  );
}
