import { t } from '@app/lib/i18n';
import { SERVER_HOSTS } from '@core/constant/servers';
import { fireAndForget } from '@core/util/fireAndForget';
import { platformFetch } from '@core/util/platformFetch';
import { openExternalUrl } from '@core/util/url';
import OpenOutsideIcon from '@icon/system/regular/arrow-square-out.svg';
import CopyIcon from '@icon/system/regular/copy.svg';
import TrashIcon from '@icon/system/regular/trash.svg';
import { Button, CopyButton, ToggleSwitch } from '@ui';
import { createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { SettingsCard, SettingsRow, SettingsSection } from '../primitives';
import { copyText } from './copy-text';
import { publicPageUrl } from './public-profile';

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?$/;
const HOSTNAME_RE =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

function authUrl(path: string): string {
  return `${SERVER_HOSTS['auth-service']}${path}`;
}

export type ManagedPublishedPage = {
  id: string;
  entityId?: string | null;
  entityKind: string;
  slug: string;
  customTitle: string;
  description?: string | null;
  showOnProfile: boolean;
  customDomainId?: string | null;
  publishedAt?: string | null;
  unpublishedAt?: string | null;
};

export type ManagedCustomDomain = {
  id: string;
  hostname: string;
  verificationToken: string;
  status: 'pending_dns' | 'verified' | 'failed';
  rootPageSlug?: string | null;
  verifiedAt?: string | null;
};

function isValidHostname(raw: string): boolean {
  const host = raw.trim().toLowerCase().replace(/\.$/, '');
  if (!HOSTNAME_RE.test(host)) return false;
  if (host === 'rox.one' || host.endsWith('.rox.one')) return false;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return false;
  }
  return true;
}

export function PublishedPagesSettings(props: { handle: string }) {
  const [pages, setPages] = createSignal<ManagedPublishedPage[]>([]);
  const [domains, setDomains] = createSignal<ManagedCustomDomain[]>([]);
  const [editingId, setEditingId] = createSignal<string | null>(null);
  const [editTitle, setEditTitle] = createSignal('');
  const [editSlug, setEditSlug] = createSignal('');
  const [pageError, setPageError] = createSignal<string>();
  const [pageStatus, setPageStatus] = createSignal<string>();

  const [newHostname, setNewHostname] = createSignal('');
  const [domainError, setDomainError] = createSignal<string>();
  const [domainStatus, setDomainStatus] = createSignal<string>();
  const [verifyingId, setVerifyingId] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);

  let hostnameInputRef: HTMLInputElement | undefined;

  const domainHostname = (id?: string | null) =>
    domains().find((d) => d.id === id && d.status === 'verified')?.hostname;

  const loadAll = async (signal?: AbortSignal) => {
    try {
      const [pagesRes, domainsRes] = await Promise.all([
        platformFetch(authUrl('/account/pages'), { signal, cache: 'no-store' }),
        platformFetch(authUrl('/account/custom-domains'), {
          signal,
          cache: 'no-store',
        }),
      ]);
      if (pagesRes.ok) {
        const data = (await pagesRes.json()) as ManagedPublishedPage[];
        setPages(Array.isArray(data) ? data : []);
      }
      if (domainsRes.ok) {
        const data = (await domainsRes.json()) as ManagedCustomDomain[];
        setDomains(Array.isArray(data) ? data : []);
      }
    } catch {
      // Keep settings screen usable even when publishing API is unreachable.
    }
  };

  onMount(() => {
    const controller = new AbortController();
    onCleanup(() => controller.abort());
    fireAndForget(loadAll(controller.signal), 'published-pages-settings.load');
  });

  const startEdit = (page: ManagedPublishedPage) => {
    setEditingId(page.id);
    setEditTitle(page.customTitle);
    setEditSlug(page.slug);
    setPageError(undefined);
    setPageStatus(undefined);
  };

  const saveEdit = async (page: ManagedPublishedPage) => {
    const title = editTitle().trim();
    const slug = editSlug().trim().toLowerCase();
    if (!title) {
      setPageError(t('roxAccount.publishTitleRequired'));
      return;
    }
    if (!SLUG_RE.test(slug)) {
      setPageError(t('roxAccount.publishSlugInvalid'));
      return;
    }
    setBusy(true);
    setPageError(undefined);
    try {
      const res = await platformFetch(authUrl('/account/pages/publish'), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entityId: page.entityId ?? null,
          entityKind: page.entityKind,
          slug,
          customTitle: title,
          description: page.description ?? null,
          showOnProfile: page.showOnProfile,
          customDomainId: page.customDomainId ?? null,
          pageId: page.id,
        }),
      });
      if (!res.ok) {
        setPageError(t('roxAccount.publishErrorNotice'));
        return;
      }
      const updated = (await res.json()) as ManagedPublishedPage;
      setPages((prev) =>
        prev.map((item) => (item.id === page.id ? updated : item))
      );
      setEditingId(null);
      setPageStatus(t('roxAccount.publishSettingsSavedNotice'));
    } catch {
      setPageError(t('roxAccount.publishErrorNotice'));
    } finally {
      setBusy(false);
    }
  };

  const toggleProfileVisibility = async (
    page: ManagedPublishedPage,
    showOnProfile: boolean
  ) => {
    setPageError(undefined);
    try {
      const res = await platformFetch(authUrl('/account/pages/publish'), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entityId: page.entityId ?? null,
          entityKind: page.entityKind,
          slug: page.slug,
          customTitle: page.customTitle,
          description: page.description ?? null,
          showOnProfile,
          customDomainId: page.customDomainId ?? null,
          pageId: page.id,
        }),
      });
      if (!res.ok) {
        setPageError(t('roxAccount.publishErrorNotice'));
        return;
      }
      const updated = (await res.json()) as ManagedPublishedPage;
      setPages((prev) =>
        prev.map((item) => (item.id === page.id ? updated : item))
      );
    } catch {
      setPageError(t('roxAccount.publishErrorNotice'));
    }
  };

  const unpublish = async (slug: string) => {
    setBusy(true);
    setPageError(undefined);
    try {
      const res = await platformFetch(
        authUrl(`/account/pages/${encodeURIComponent(slug)}/unpublish`),
        { method: 'POST' }
      );
      if (!res.ok) {
        setPageError(t('roxAccount.publishErrorNotice'));
        return;
      }
      const updated = (await res.json()) as ManagedPublishedPage;
      setPages((prev) =>
        prev.map((item) => (item.slug === slug ? updated : item))
      );
      setPageStatus(t('roxAccount.publishUnpublishedNotice'));
    } catch {
      setPageError(t('roxAccount.publishErrorNotice'));
    } finally {
      setBusy(false);
    }
  };

  const addDomain = async (event: SubmitEvent) => {
    event.preventDefault();
    setDomainError(undefined);
    setDomainStatus(undefined);
    const cleaned = newHostname().trim().toLowerCase().replace(/\.$/, '');
    if (!isValidHostname(cleaned)) {
      setDomainError(t('roxAccount.domainsHostnameInvalid'));
      hostnameInputRef?.focus();
      return;
    }
    setBusy(true);
    try {
      const res = await platformFetch(authUrl('/account/custom-domains'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hostname: cleaned }),
      });
      if (res.status === 409) {
        setDomainError(t('roxAccount.domainsConflictError'));
        return;
      }
      if (!res.ok) {
        setDomainError(t('roxAccount.domainsCreateError'));
        return;
      }
      const created = (await res.json()) as ManagedCustomDomain;
      setDomains((prev) => [created, ...prev]);
      setNewHostname('');
    } catch {
      setDomainError(t('roxAccount.domainsCreateError'));
    } finally {
      setBusy(false);
    }
  };

  const verifyDomain = async (domainId: string) => {
    setVerifyingId(domainId);
    setDomainError(undefined);
    setDomainStatus(undefined);
    try {
      const res = await platformFetch(
        authUrl(
          `/account/custom-domains/${encodeURIComponent(domainId)}/verify`
        ),
        { method: 'POST' }
      );
      if (!res.ok) {
        setDomainError(t('roxAccount.domainsCreateError'));
        return;
      }
      const data = (await res.json()) as {
        domain: ManagedCustomDomain;
        verified: boolean;
        message: string;
      };
      setDomains((prev) =>
        prev.map((item) => (item.id === domainId ? data.domain : item))
      );
      if (data.verified) {
        setDomainStatus(data.message);
      } else {
        setDomainError(data.message);
      }
    } catch {
      setDomainError(t('roxAccount.domainsCreateError'));
    } finally {
      setVerifyingId(null);
    }
  };

  const updateRootSlug = async (domainId: string, rootPageSlug: string) => {
    setDomainError(undefined);
    setDomainStatus(undefined);
    try {
      const res = await platformFetch(
        authUrl(`/account/custom-domains/${encodeURIComponent(domainId)}`),
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ rootPageSlug }),
        }
      );
      if (!res.ok) {
        setDomainError(t('roxAccount.domainsCreateError'));
        return;
      }
      const updated = (await res.json()) as ManagedCustomDomain;
      setDomains((prev) =>
        prev.map((item) => (item.id === domainId ? updated : item))
      );
      setDomainStatus(t('roxAccount.domainsRootSaved'));
    } catch {
      setDomainError(t('roxAccount.domainsCreateError'));
    }
  };

  const deleteDomain = async (domainId: string) => {
    setBusy(true);
    setDomainError(undefined);
    try {
      const res = await platformFetch(
        authUrl(`/account/custom-domains/${encodeURIComponent(domainId)}`),
        { method: 'DELETE' }
      );
      if (!res.ok && res.status !== 204) {
        setDomainError(t('roxAccount.domainsCreateError'));
        return;
      }
      setDomains((prev) => prev.filter((item) => item.id !== domainId));
      setPages((prev) =>
        prev.map((page) =>
          page.customDomainId === domainId
            ? { ...page, customDomainId: null }
            : page
        )
      );
    } catch {
      setDomainError(t('roxAccount.domainsCreateError'));
    } finally {
      setBusy(false);
    }
  };

  const domainStatusLabel = (status: ManagedCustomDomain['status']) => {
    if (status === 'verified') return t('roxAccount.domainsStatusVerified');
    if (status === 'failed') return t('roxAccount.domainsStatusFailed');
    return t('roxAccount.domainsStatusPending');
  };

  const activePages = () =>
    pages().filter((page) => page.publishedAt && !page.unpublishedAt);

  return (
    <div class="flex flex-col gap-8">
      <SettingsSection
        title={t('roxAccount.publishProfilePagesSection')}
        target="Published pages"
      >
        <SettingsCard>
          <Show when={pageStatus()}>
            {(msg) => (
              <p role="status" class="px-4 pt-3 text-xs text-success">
                {msg()}
              </p>
            )}
          </Show>
          <Show when={pageError()}>
            {(err) => (
              <p role="alert" class="px-4 pt-3 text-xs text-failure">
                {err()}
              </p>
            )}
          </Show>
          <For
            each={pages()}
            fallback={
              <SettingsRow label={t('roxAccount.publishNoPages')} muted />
            }
          >
            {(page) => {
              const live = () =>
                Boolean(page.publishedAt && !page.unpublishedAt);
              const url = () =>
                publicPageUrl(
                  props.handle,
                  page.slug,
                  domainHostname(page.customDomainId)
                );
              return (
                <div class="flex flex-col gap-3 border-b border-edge-muted px-4 py-3 last:border-b-0">
                  <div class="flex flex-wrap items-center justify-between gap-3">
                    <div class="min-w-0 flex-1">
                      <div class="flex items-center gap-2">
                        <span class="truncate font-medium text-ink">
                          {page.customTitle}
                        </span>
                        <span class="rounded-full bg-active px-2 py-0.5 text-xs text-ink-muted">
                          {live()
                            ? t('roxAccount.publishStatusLive')
                            : t('roxAccount.publishStatusUnpublished')}
                        </span>
                      </div>
                      <p class="truncate text-xs text-ink-muted">
                        /{page.slug} · {page.entityKind}
                      </p>
                    </div>
                    <div class="flex flex-wrap items-center gap-2">
                      <ToggleSwitch
                        size="sm"
                        label={t('roxAccount.publishShowOnProfileLabel')}
                        labelClass="sr-only"
                        checked={page.showOnProfile}
                        onChange={(checked) =>
                          fireAndForget(
                            toggleProfileVisibility(page, checked),
                            'published-pages.toggle'
                          )
                        }
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => startEdit(page)}
                      >
                        {t('roxAccount.publishEditTitle')}
                      </Button>
                      <Show when={live()}>
                        <CopyButton
                          variant="secondary"
                          size="sm"
                          icon={<CopyIcon class="size-3.5" />}
                          copiedTooltip={t('roxAccount.copied')}
                          onClick={() => copyText(url())}
                        >
                          {t('roxAccount.copy')}
                        </CopyButton>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => openExternalUrl(url())}
                        >
                          <OpenOutsideIcon class="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={busy()}
                          onClick={() =>
                            fireAndForget(
                              unpublish(page.slug),
                              'published-pages.unpublish'
                            )
                          }
                        >
                          {t('roxAccount.unpublishButton')}
                        </Button>
                      </Show>
                    </div>
                  </div>
                  <Show when={editingId() === page.id}>
                    <div class="flex flex-wrap items-end gap-2 pt-1">
                      <div class="flex min-w-40 flex-1 flex-col gap-1">
                        <label
                          for={`edit-title-${page.id}`}
                          class="text-xs text-ink-muted"
                        >
                          {t('roxAccount.publishTitleLabel')}
                        </label>
                        <input
                          id={`edit-title-${page.id}`}
                          type="text"
                          class="settings-input"
                          value={editTitle()}
                          onInput={(e) => setEditTitle(e.currentTarget.value)}
                        />
                      </div>
                      <div class="flex min-w-40 flex-1 flex-col gap-1">
                        <label
                          for={`edit-slug-${page.id}`}
                          class="text-xs text-ink-muted"
                        >
                          {t('roxAccount.publishSlugLabel')}
                        </label>
                        <input
                          id={`edit-slug-${page.id}`}
                          type="text"
                          autocorrect="off"
                          autocapitalize="none"
                          spellcheck={false}
                          class="settings-input font-mono text-xs"
                          value={editSlug()}
                          onInput={(e) => setEditSlug(e.currentTarget.value)}
                        />
                      </div>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        disabled={busy()}
                        onClick={() =>
                          fireAndForget(saveEdit(page), 'published-pages.save')
                        }
                      >
                        {t('roxAccount.publishSavePage')}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setEditingId(null)}
                      >
                        {t('roxAccount.cancel')}
                      </Button>
                    </div>
                  </Show>
                </div>
              );
            }}
          </For>
        </SettingsCard>
      </SettingsSection>

      <SettingsSection
        title={t('roxAccount.domainsSectionTitle')}
        target="Custom domains"
        description={t('roxAccount.domainsSectionDesc')}
      >
        <SettingsCard>
          <form
            class="flex flex-wrap items-end gap-2 border-b border-edge-muted px-4 py-3"
            novalidate
            onSubmit={(event) =>
              fireAndForget(addDomain(event), 'custom-domains.add')
            }
          >
            <div class="flex min-w-52 flex-1 flex-col gap-1">
              <label
                for="new-custom-domain"
                class="text-xs font-medium text-ink"
              >
                {t('roxAccount.domainsAddLabel')}
              </label>
              <input
                ref={hostnameInputRef}
                id="new-custom-domain"
                name="hostname"
                type="text"
                autocorrect="off"
                autocapitalize="none"
                spellcheck={false}
                placeholder={t('roxAccount.domainsAddPlaceholder')}
                class="settings-input w-full"
                value={newHostname()}
                aria-invalid={domainError() ? 'true' : undefined}
                onInput={(e) => {
                  setNewHostname(e.currentTarget.value);
                  if (domainError()) setDomainError(undefined);
                }}
              />
            </div>
            <Button type="submit" variant="primary" size="sm" disabled={busy()}>
              {t('roxAccount.domainsAddButton')}
            </Button>
          </form>

          <Show when={domainStatus()}>
            {(msg) => (
              <p role="status" class="px-4 pt-3 text-xs text-success">
                {msg()}
              </p>
            )}
          </Show>
          <Show when={domainError()}>
            {(err) => (
              <p role="alert" class="px-4 pt-3 text-xs text-failure">
                {err()}
              </p>
            )}
          </Show>

          <For
            each={domains()}
            fallback={
              <SettingsRow label={t('roxAccount.domainsEmpty')} muted />
            }
          >
            {(domain) => {
              const txtHost = () => `_rox-verify.${domain.hostname}`;
              const txtVal = () => `rox-verify=${domain.verificationToken}`;
              return (
                <div class="flex flex-col gap-3 border-b border-edge-muted px-4 py-3 last:border-b-0">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex items-center gap-2">
                      <span class="font-medium text-ink">
                        {domain.hostname}
                      </span>
                      <span
                        class={
                          domain.status === 'verified'
                            ? 'rounded-full border border-accent/30 bg-accent/10 px-2 py-0.5 text-xs text-accent'
                            : 'rounded-full bg-active px-2 py-0.5 text-xs text-ink-muted'
                        }
                      >
                        {domainStatusLabel(domain.status)}
                      </span>
                    </div>
                    <div class="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={verifyingId() === domain.id}
                        onClick={() =>
                          fireAndForget(
                            verifyDomain(domain.id),
                            'custom-domains.verify'
                          )
                        }
                      >
                        {verifyingId() === domain.id
                          ? t('roxAccount.domainsVerifying')
                          : t('roxAccount.domainsVerifyButton')}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={t('roxAccount.domainsDeleteButton')}
                        disabled={busy()}
                        onClick={() =>
                          fireAndForget(
                            deleteDomain(domain.id),
                            'custom-domains.delete'
                          )
                        }
                      >
                        <TrashIcon class="size-4" />
                      </Button>
                    </div>
                  </div>

                  <div class="flex flex-col gap-1.5 rounded-lg bg-active/50 p-3 text-xs">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <span class="font-mono text-ink">
                        {t('roxAccount.domainsCnameLabel')}: {domain.hostname} →
                        publish.rox.one
                      </span>
                      <CopyButton
                        variant="ghost"
                        size="sm"
                        icon={<CopyIcon class="size-3.5" />}
                        copiedTooltip={t('roxAccount.copied')}
                        onClick={() => copyText('publish.rox.one')}
                      >
                        {t('roxAccount.copy')}
                      </CopyButton>
                    </div>
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <span class="break-all font-mono text-ink">
                        {t('roxAccount.domainsTxtLabel')}: {txtHost()} →{' '}
                        {txtVal()}
                      </span>
                      <CopyButton
                        variant="ghost"
                        size="sm"
                        icon={<CopyIcon class="size-3.5" />}
                        copiedTooltip={t('roxAccount.copied')}
                        onClick={() => copyText(txtVal())}
                      >
                        {t('roxAccount.copy')}
                      </CopyButton>
                    </div>
                  </div>

                  <div class="flex flex-wrap items-center gap-2 text-xs">
                    <label
                      for={`root-page-${domain.id}`}
                      class="text-ink-muted"
                    >
                      {t('roxAccount.domainsRootPageLabel')}
                    </label>
                    <select
                      id={`root-page-${domain.id}`}
                      class="settings-input"
                      value={domain.rootPageSlug ?? ''}
                      onChange={(e) =>
                        fireAndForget(
                          updateRootSlug(domain.id, e.currentTarget.value),
                          'custom-domains.root-page'
                        )
                      }
                    >
                      <option value="">
                        {t('roxAccount.domainsRootPageNone')}
                      </option>
                      <For each={activePages()}>
                        {(page) => (
                          <option value={page.slug}>
                            {page.customTitle} (/{page.slug})
                          </option>
                        )}
                      </For>
                    </select>
                  </div>
                </div>
              );
            }}
          </For>
        </SettingsCard>
      </SettingsSection>
    </div>
  );
}
