import { t } from '@app/lib/i18n';
import { SERVER_HOSTS } from '@core/constant/servers';
import { fireAndForget } from '@core/util/fireAndForget';
import { platformFetch } from '@core/util/platformFetch';
import { openExternalUrl } from '@core/util/url';
import OpenOutsideIcon from '@icon/system/regular/arrow-square-out.svg';
import CopyIcon from '@icon/system/regular/copy.svg';
import GlobeIcon from '@icon/system/regular/globe.svg';
import { markdownToPublicText } from '@rox-one/lexical-core/utils/parsers';
import { storageServiceClient } from '@service-storage/client';
import { Button, CopyButton } from '@ui';
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  onCleanup,
  Show,
} from 'solid-js';

export const PAGE_SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?$/;
export const RESERVED_PAGE_SLUGS = new Set([
  'account',
  'admin',
  'api',
  'app',
  'assets',
  'auth',
  'book',
  'channels',
  'docs',
  'domains',
  'form',
  'health',
  'internal',
  'join',
  'login',
  'logout',
  'mcp',
  'meet',
  'owner',
  'p',
  'pages',
  'profile',
  'public',
  'settings',
  'signup',
  'static',
  'teams',
]);

export function slugifyTitle(raw: string): string {
  const slug = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
  if (!slug || RESERVED_PAGE_SLUGS.has(slug)) return 'page';
  return slug;
}

export function isValidPageSlug(raw: string): boolean {
  const normalized = raw.trim().toLowerCase();
  return (
    normalized.length >= 1 &&
    normalized.length <= 80 &&
    PAGE_SLUG_RE.test(normalized) &&
    !RESERVED_PAGE_SLUGS.has(normalized)
  );
}

type PublishedPageWire = {
  id: string;
  entityId?: string | null;
  entityKind: string;
  slug: string;
  customTitle: string;
  description?: string | null;
  contentSnapshot?: string | null;
  showOnProfile: boolean;
  customDomainId?: string | null;
  publishedAt?: string | null;
  unpublishedAt?: string | null;
};

type CustomDomainWire = {
  id: string;
  hostname: string;
  status: 'pending_dns' | 'verified' | 'failed';
  rootPageSlug?: string | null;
};

type AccountProfileWire = {
  handle?: string;
  visibility?: 'private' | 'public';
};

function authUrl(path: string): string {
  return `${SERVER_HOSTS['auth-service']}${path}`;
}

/**
 * The text visitors will read, copied now. Undefined for a file without text,
 * so the page keeps what it has.
 */
async function readPublicText(entityId: string): Promise<string | undefined> {
  const text = await storageServiceClient.getDocumentText({
    documentId: entityId,
  });
  if (text.isErr()) throw new Error('Document text could not be read');
  return text.value == null ? undefined : markdownToPublicText(text.value);
}

export interface PublishPageSectionProps {
  entityId: string;
  entityKind: string;
  defaultTitle: string;
  open: boolean;
  onEnablePublicLink?: () => void;
}

export function PublishPageSection(props: PublishPageSectionProps) {
  const [loaded, setLoaded] = createSignal(false);
  const [handle, setHandle] = createSignal('');
  const [profilePrivate, setProfilePrivate] = createSignal(false);
  const [published, setPublished] = createSignal<PublishedPageWire | null>(
    null
  );
  const [domains, setDomains] = createSignal<CustomDomainWire[]>([]);

  const [title, setTitle] = createSignal(props.defaultTitle);
  const [slug, setSlug] = createSignal(slugifyTitle(props.defaultTitle));
  const [description, setDescription] = createSignal('');
  const [showOnProfile, setShowOnProfile] = createSignal(true);
  const [customDomainId, setCustomDomainId] = createSignal('');

  const [titleTouched, setTitleTouched] = createSignal(false);
  const [slugTouched, setSlugTouched] = createSignal(false);
  const [titleError, setTitleError] = createSignal<string>();
  const [slugError, setSlugError] = createSignal<string>();
  const [saving, setSaving] = createSignal(false);
  const [statusMessage, setStatusMessage] = createSignal<string>();
  const [errorMessage, setErrorMessage] = createSignal<string>();

  let titleInputRef: HTMLInputElement | undefined;
  let slugInputRef: HTMLInputElement | undefined;

  const isLive = createMemo(() => {
    const page = published();
    return Boolean(page?.publishedAt && !page?.unpublishedAt);
  });

  const selectedDomain = createMemo(() =>
    domains().find((domain) => domain.id === customDomainId())
  );

  const previewUrl = createMemo(() => {
    const normalizedSlug = slug().trim().toLowerCase() || 'page';
    const domain = selectedDomain();
    if (domain?.status === 'verified') {
      return `https://${domain.hostname}/${normalizedSlug}`;
    }
    const h = handle() || 'handle';
    return `https://rox.one/@${h}/${normalizedSlug}`;
  });

  const openTargetUrl = createMemo(() => {
    const page = published();
    const activeSlug = page?.slug || slug().trim().toLowerCase();
    const domain = domains().find(
      (item) => item.id === (page?.customDomainId ?? customDomainId())
    );
    if (domain?.status === 'verified') {
      return `https://${domain.hostname}/${activeSlug}`;
    }
    const h = handle();
    if (h && activeSlug) {
      return `https://rox.one/@${h}/${activeSlug}`;
    }
    return previewUrl();
  });

  createEffect(() => {
    if (!props.open) return;
    const entityId = props.entityId;
    const controller = new AbortController();
    onCleanup(() => controller.abort());

    const load = async () => {
      try {
        const [profileRes, pageRes, domainsRes] = await Promise.all([
          platformFetch(authUrl('/account/profile'), {
            signal: controller.signal,
            cache: 'no-store',
          }),
          platformFetch(
            authUrl(`/account/pages/by-entity/${encodeURIComponent(entityId)}`),
            { signal: controller.signal, cache: 'no-store' }
          ),
          platformFetch(authUrl('/account/custom-domains'), {
            signal: controller.signal,
            cache: 'no-store',
          }),
        ]);
        if (controller.signal.aborted) return;

        if (profileRes.ok) {
          const profile = (await profileRes.json()) as AccountProfileWire;
          if (profile.handle) setHandle(profile.handle);
          setProfilePrivate(profile.visibility !== 'public');
        }
        if (domainsRes.ok) {
          const domainList = (await domainsRes.json()) as CustomDomainWire[];
          setDomains(Array.isArray(domainList) ? domainList : []);
        }
        if (pageRes.ok) {
          const page = (await pageRes.json()) as PublishedPageWire;
          setPublished(page);
          setTitle(page.customTitle);
          setSlug(page.slug);
          setDescription(page.description ?? '');
          setShowOnProfile(page.showOnProfile);
          setCustomDomainId(page.customDomainId ?? '');
        } else {
          setPublished(null);
          setTitle(props.defaultTitle);
          setSlug(slugifyTitle(props.defaultTitle));
          setDescription('');
          setShowOnProfile(true);
          setCustomDomainId('');
        }
      } catch {
        // Keep form interactive even if status fetch fails offline or in unit tests.
      } finally {
        if (!controller.signal.aborted) setLoaded(true);
      }
    };
    fireAndForget(load(), 'publish-page.load');
  });

  const validateTitle = (value: string): string | undefined =>
    value.trim().length > 0 ? undefined : t('roxAccount.publishTitleRequired');

  const validateSlug = (value: string): string | undefined =>
    isValidPageSlug(value) ? undefined : t('roxAccount.publishSlugInvalid');

  const handleSubmit = async (event: SubmitEvent) => {
    event.preventDefault();
    if (saving()) return;
    setStatusMessage(undefined);
    setErrorMessage(undefined);

    setTitleTouched(true);
    setSlugTouched(true);
    const nextTitleErr = validateTitle(title());
    const nextSlugErr = validateSlug(slug());
    setTitleError(nextTitleErr);
    setSlugError(nextSlugErr);

    if (nextTitleErr) {
      titleInputRef?.focus();
      return;
    }
    if (nextSlugErr) {
      slugInputRef?.focus();
      return;
    }

    setSaving(true);
    try {
      const contentSnapshot =
        props.entityKind === 'database'
          ? undefined
          : await readPublicText(props.entityId);
      const response = await platformFetch(authUrl('/account/pages/publish'), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entityId: props.entityId,
          entityKind: props.entityKind,
          slug: slug().trim().toLowerCase(),
          customTitle: title().trim(),
          description: description().trim() || null,
          contentSnapshot,
          showOnProfile: showOnProfile(),
          customDomainId: customDomainId() || null,
        }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          message?: string;
        } | null;
        setErrorMessage(body?.message || t('roxAccount.publishErrorNotice'));
        return;
      }
      const saved = (await response.json()) as PublishedPageWire;
      setPublished(saved);
      setTitle(saved.customTitle);
      setSlug(saved.slug);
      setDescription(saved.description ?? '');
      setShowOnProfile(saved.showOnProfile);
      setCustomDomainId(saved.customDomainId ?? '');
      props.onEnablePublicLink?.();
      setStatusMessage(t('roxAccount.publishSavedNotice'));
    } catch {
      setErrorMessage(t('roxAccount.publishErrorNotice'));
    } finally {
      setSaving(false);
    }
  };

  const handleUnpublish = async () => {
    const active = published();
    if (!active || saving()) return;
    setStatusMessage(undefined);
    setErrorMessage(undefined);
    setSaving(true);
    try {
      const response = await platformFetch(
        authUrl(`/account/pages/${encodeURIComponent(active.slug)}/unpublish`),
        { method: 'POST' }
      );
      if (!response.ok) {
        setErrorMessage(t('roxAccount.publishErrorNotice'));
        return;
      }
      const updated = (await response.json()) as PublishedPageWire;
      setPublished(updated);
      setStatusMessage(t('roxAccount.publishUnpublishedNotice'));
    } catch {
      setErrorMessage(t('roxAccount.publishErrorNotice'));
    } finally {
      setSaving(false);
    }
  };

  const titleInputId = `publish-title-${props.entityId}`;
  const slugInputId = `publish-slug-${props.entityId}`;
  const slugHintId = `publish-slug-hint-${props.entityId}`;
  const slugErrId = `publish-slug-err-${props.entityId}`;
  const titleErrId = `publish-title-err-${props.entityId}`;
  const descInputId = `publish-desc-${props.entityId}`;
  const profileToggleId = `publish-profile-${props.entityId}`;
  const domainSelectId = `publish-domain-${props.entityId}`;

  return (
    <section class="flex flex-col gap-3 p-4 text-sm text-ink">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <GlobeIcon
            class="size-4 shrink-0 text-ink-muted"
            aria-hidden="true"
          />
          <h3 class="font-medium">{t('roxAccount.publishSectionTitle')}</h3>
          <Show when={loaded() && published()}>
            <span
              class={
                isLive()
                  ? 'rounded-full border border-accent/30 bg-accent/10 px-2 py-0.5 text-xs font-medium text-accent'
                  : 'rounded-full border border-edge-muted bg-edge-muted px-2 py-0.5 text-xs font-medium text-ink-muted'
              }
            >
              {isLive()
                ? t('roxAccount.publishStatusLive')
                : t('roxAccount.publishStatusUnpublished')}
            </span>
          </Show>
        </div>
        <Show when={isLive()}>
          <div class="flex items-center gap-1.5">
            <CopyButton
              variant="secondary"
              size="sm"
              icon={<CopyIcon class="size-3.5" />}
              copiedTooltip={t('roxAccount.copied')}
              onClick={() => navigator.clipboard?.writeText(openTargetUrl())}
            >
              <span>{t('roxAccount.publishCopyUrl')}</span>
            </CopyButton>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => openExternalUrl(openTargetUrl())}
            >
              <span>{t('roxAccount.publishOpenPage')}</span>
              <OpenOutsideIcon class="size-3.5" />
            </Button>
          </div>
        </Show>
      </div>
      <p class="text-xs text-ink-muted">{t('roxAccount.publishSectionDesc')}</p>
      <Show when={profilePrivate()}>
        <p
          role="note"
          class="rounded-lg bg-alert-bg px-3 py-2 text-xs text-alert-ink"
        >
          {t('roxAccount.publishPrivateProfileHint')}
        </p>
      </Show>

      <form
        class="flex flex-col gap-3"
        novalidate
        onSubmit={(event) =>
          fireAndForget(handleSubmit(event), 'publish-page.submit')
        }
      >
        <div class="flex flex-col gap-1">
          <label for={titleInputId} class="text-xs font-medium text-ink">
            {t('roxAccount.publishTitleLabel')}{' '}
            <span aria-hidden="true">*</span>
          </label>
          <input
            ref={titleInputRef}
            id={titleInputId}
            name="customTitle"
            type="text"
            required
            maxLength={180}
            class="settings-input w-full"
            placeholder={t('roxAccount.publishTitlePlaceholder')}
            value={title()}
            aria-invalid={titleError() ? 'true' : undefined}
            aria-describedby={titleError() ? titleErrId : undefined}
            onInput={(event) => {
              setTitle(event.currentTarget.value);
              if (titleError()) setTitleError(undefined);
            }}
            onBlur={() => {
              if (titleTouched()) setTitleError(validateTitle(title()));
            }}
          />
          <Show when={titleError()}>
            {(err) => (
              <span id={titleErrId} role="alert" class="text-xs text-failure">
                {err()}
              </span>
            )}
          </Show>
        </div>

        <div class="flex flex-col gap-1">
          <label for={slugInputId} class="text-xs font-medium text-ink">
            {t('roxAccount.publishSlugLabel')} <span aria-hidden="true">*</span>
          </label>
          <input
            ref={slugInputRef}
            id={slugInputId}
            name="slug"
            type="text"
            required
            maxLength={80}
            autocorrect="off"
            autocapitalize="none"
            spellcheck={false}
            class="settings-input w-full font-mono text-xs"
            placeholder={t('roxAccount.publishSlugPlaceholder')}
            value={slug()}
            aria-invalid={slugError() ? 'true' : undefined}
            aria-describedby={
              slugError() ? `${slugHintId} ${slugErrId}` : slugHintId
            }
            onInput={(event) => {
              setSlug(event.currentTarget.value);
              if (slugError()) setSlugError(undefined);
            }}
            onBlur={() => {
              if (slugTouched() || slug().trim().length > 0) {
                setSlugTouched(true);
                setSlugError(validateSlug(slug()));
              }
            }}
          />
          <span id={slugHintId} class="text-xs text-ink-muted">
            {previewUrl()} · {t('roxAccount.publishSlugHint')}
          </span>
          <Show when={slugError()}>
            {(err) => (
              <span id={slugErrId} role="alert" class="text-xs text-failure">
                {err()}
              </span>
            )}
          </Show>
        </div>

        <div class="flex flex-col gap-1">
          <label for={descInputId} class="text-xs font-medium text-ink">
            {t('roxAccount.publishDescLabel')}
          </label>
          <input
            id={descInputId}
            name="description"
            type="text"
            maxLength={500}
            class="settings-input w-full"
            placeholder={t('roxAccount.publishDescPlaceholder')}
            value={description()}
            onInput={(event) => setDescription(event.currentTarget.value)}
          />
        </div>

        <Show when={domains().length > 0}>
          <div class="flex flex-col gap-1">
            <label for={domainSelectId} class="text-xs font-medium text-ink">
              {t('roxAccount.publishCustomDomainLabel')}
            </label>
            <select
              id={domainSelectId}
              name="customDomainId"
              class="settings-input w-full"
              value={customDomainId()}
              onChange={(event) => setCustomDomainId(event.currentTarget.value)}
            >
              <option value="">
                {t('roxAccount.publishCustomDomainNone')}
              </option>
              <For each={domains()}>
                {(domain) => (
                  <option value={domain.id}>
                    {domain.hostname}
                    {domain.status === 'verified'
                      ? ''
                      : ` ${t('roxAccount.publishDomainPendingSuffix')}`}
                  </option>
                )}
              </For>
            </select>
          </div>
        </Show>

        <div class="flex items-start gap-2">
          <input
            id={profileToggleId}
            name="showOnProfile"
            type="checkbox"
            class="mt-0.5 size-4 accent-accent"
            checked={showOnProfile()}
            onChange={(event) => setShowOnProfile(event.currentTarget.checked)}
          />
          <label for={profileToggleId} class="flex flex-col gap-0.5 text-xs">
            <span class="font-medium text-ink">
              {t('roxAccount.publishShowOnProfileLabel')}
            </span>
            <span class="text-ink-muted">
              {t('roxAccount.publishShowOnProfileDesc')}
            </span>
          </label>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div class="flex items-center gap-2">
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={saving()}
            >
              {isLive()
                ? t('roxAccount.publishUpdateButton')
                : t('roxAccount.publishButton')}
            </Button>
            <Show when={isLive()}>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={saving()}
                onClick={() =>
                  fireAndForget(handleUnpublish(), 'publish-page.unpublish')
                }
              >
                {t('roxAccount.unpublishButton')}
              </Button>
            </Show>
          </div>
        </div>

        <Show when={statusMessage()}>
          {(msg) => (
            <p role="status" class="text-xs text-success">
              {msg()}
            </p>
          )}
        </Show>
        <Show when={errorMessage()}>
          {(err) => (
            <p role="alert" class="text-xs text-failure">
              {err()}
            </p>
          )}
        </Show>
      </form>
    </section>
  );
}
