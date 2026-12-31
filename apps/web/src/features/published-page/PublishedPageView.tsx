import {
  fetchPublicDomain,
  fetchPublicDomainPage,
  fetchPublicPage,
  fetchPublicProfile,
  type PublicPageDetail,
  type PublicProfile,
  publicPageUrl,
  publicProfileUrl,
} from '@app/features/settings/rox-account/public-profile';
import { isSafeProfileUrl } from '@app/features/settings/rox-account/types';
import { t } from '@app/lib/i18n';
import { fireAndForget } from '@core/util/fireAndForget';
import { openExternalUrl } from '@core/util/url';
import OpenOutsideIcon from '@icon/system/regular/arrow-square-out.svg';
import CodeIcon from '@icon/system/regular/code.svg';
import DatabaseIcon from '@icon/system/regular/database.svg';
import FileTextIcon from '@icon/system/regular/file-text.svg';
import GlobeIcon from '@icon/system/regular/globe.svg';
import { Avatar, Button } from '@ui';
import {
  createEffect,
  createSignal,
  For,
  Match,
  onCleanup,
  Show,
  Switch,
} from 'solid-js';

export type PublishedLocationResolution =
  | { kind: 'rox_profile'; handle: string }
  | { kind: 'rox_page'; handle: string; slug: string }
  | { kind: 'custom_domain_root'; hostname: string }
  | { kind: 'custom_domain_page'; hostname: string; slug: string };

/**
 * Resolves either a `/p/:handle[/:slug]` path on Rox or a custom publication
 * domain request (`hostname` + `pathname`).
 */
export function resolvePublishedLocation(input: {
  hostname: string;
  pathname: string;
}): PublishedLocationResolution | null {
  const host = input.hostname.trim().toLowerCase().replace(/\.$/, '');
  const segments = input.pathname.split('/').filter(Boolean);

  const isRoxHost =
    !host ||
    host === 'rox.one' ||
    host.endsWith('.rox.one') ||
    host === 'localhost' ||
    host === '127.0.0.1';

  if (isRoxHost) {
    if (segments[0] === 'p' && segments[1]) {
      const handle = decodeURIComponent(segments[1]);
      if (segments[2]) {
        return {
          kind: 'rox_page',
          handle,
          slug: decodeURIComponent(segments[2]),
        };
      }
      return { kind: 'rox_profile', handle };
    }
    if (segments[0]?.startsWith('@') && segments[0].length > 1) {
      const handle = decodeURIComponent(segments[0].slice(1));
      if (segments[1]) {
        return {
          kind: 'rox_page',
          handle,
          slug: decodeURIComponent(segments[1]),
        };
      }
      return { kind: 'rox_profile', handle };
    }
    return null;
  }

  if (segments[0]) {
    return {
      kind: 'custom_domain_page',
      hostname: host,
      slug: decodeURIComponent(segments[0]),
    };
  }
  return { kind: 'custom_domain_root', hostname: host };
}

function EntityGlyph(props: { kind: string }) {
  return (
    <Switch
      fallback={
        <FileTextIcon
          class="size-4 shrink-0 text-ink-muted"
          aria-hidden="true"
        />
      }
    >
      <Match when={props.kind === 'database'}>
        <DatabaseIcon
          class="size-4 shrink-0 text-ink-muted"
          aria-hidden="true"
        />
      </Match>
      <Match when={props.kind === 'code' || props.kind === 'artifact'}>
        <CodeIcon class="size-4 shrink-0 text-ink-muted" aria-hidden="true" />
      </Match>
    </Switch>
  );
}

const FENCE_RE = /(^```[^\n]*\n[\s\S]*?^```[ \t]*$)/m;
const ESCAPED_RE = /\\([!-/:-@[-`{-~])/g;
const INLINE_RE =
  /(\\[!-/:-@[-`{-~]|\*\*[^*\n]+\*\*|`[^`\n]+`|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\))/;

/** Bold, code and web links of one block; everything else stays plain text. */
function InlineText(props: { text: string }) {
  return (
    <For each={props.text.split(INLINE_RE)}>
      {(part, index) => {
        if (index() % 2 === 0) return part;
        if (part.startsWith('\\')) return part.slice(1);
        if (part.startsWith('**')) {
          return <strong>{part.slice(2, -2).replace(ESCAPED_RE, '$1')}</strong>;
        }
        if (part.startsWith('`')) {
          return <code class="font-mono text-sm">{part.slice(1, -1)}</code>;
        }
        const split = part.indexOf('](');
        return (
          <a
            href={part.slice(split + 2, -1)}
            target="_blank"
            rel="noopener noreferrer nofollow"
            class="underline"
          >
            {part.slice(1, split).replace(ESCAPED_RE, '$1')}
          </a>
        );
      }}
    </For>
  );
}

/**
 * Safely renders a text/markdown snapshot as plain DOM elements without
 * `innerHTML` or HTML injection risk.
 */
function SafeSnapshotContent(props: { snapshot: string }) {
  const blocks = () =>
    props.snapshot
      .split(FENCE_RE)
      .flatMap((part, index) => (index % 2 ? [part] : part.split(/\n{2,}/)));
  return (
    <div class="flex flex-col gap-4 text-base leading-relaxed text-ink">
      <For each={blocks()}>
        {(block) => {
          const trimmed = block.trim();
          if (!trimmed) return null;
          if (trimmed.startsWith('### ')) {
            return (
              <h3 class="text-lg font-medium">
                <InlineText text={trimmed.slice(4)} />
              </h3>
            );
          }
          if (trimmed.startsWith('## ')) {
            return (
              <h2 class="text-xl font-medium">
                <InlineText text={trimmed.slice(3)} />
              </h2>
            );
          }
          if (trimmed.startsWith('# ')) {
            return (
              <h2 class="text-2xl font-medium">
                <InlineText text={trimmed.slice(2)} />
              </h2>
            );
          }
          if (trimmed.startsWith('```') && trimmed.endsWith('```')) {
            const inner = trimmed
              .replace(/^```[^\n]*\n?/, '')
              .replace(/```$/, '');
            return (
              <pre class="overflow-x-auto rounded-xl border border-card-line bg-active p-4 font-mono text-sm">
                <code>{inner}</code>
              </pre>
            );
          }
          return (
            <p class="whitespace-pre-line wrap-anywhere">
              <InlineText text={trimmed} />
            </p>
          );
        }}
      </For>
    </div>
  );
}

function NotFoundState() {
  return (
    <div class="mx-auto flex min-h-96 max-w-xl flex-col items-center justify-center gap-3 px-6 py-16 text-center">
      <span class="flex size-12 items-center justify-center rounded-full bg-active text-ink-muted">
        <GlobeIcon class="size-6" aria-hidden="true" />
      </span>
      <h1 class="text-xl font-medium text-ink">
        {t('roxAccount.publicPageNotFoundTitle')}
      </h1>
      <p class="text-sm text-ink-muted">
        {t('roxAccount.publicPageNotFoundText')}
      </p>
    </div>
  );
}

export interface PublishedPageViewProps {
  handle?: string;
  slug?: string;
  customHostname?: string;
}

export function PublishedPageView(props: PublishedPageViewProps) {
  const [state, setState] = createSignal<
    | { kind: 'loading' }
    | { kind: 'not_found' }
    | { kind: 'error' }
    | {
        kind: 'page';
        handle: string;
        displayName: string;
        avatarUrl?: string | null;
        page: PublicPageDetail;
      }
    | { kind: 'profile'; profile: PublicProfile }
  >({ kind: 'loading' });

  createEffect(() => {
    const handle = props.handle;
    const slug = props.slug;
    const customHostname = props.customHostname;
    const controller = new AbortController();
    onCleanup(() => controller.abort());
    setState({ kind: 'loading' });

    const run = async () => {
      try {
        if (customHostname && slug) {
          const res = await fetchPublicDomainPage(
            customHostname,
            slug,
            controller.signal
          );
          if (controller.signal.aborted) return;
          setState(
            res
              ? {
                  kind: 'page',
                  handle: res.handle,
                  displayName: res.displayName,
                  avatarUrl: res.avatarUrl,
                  page: res.page,
                }
              : { kind: 'not_found' }
          );
          return;
        }
        if (customHostname) {
          const res = await fetchPublicDomain(
            customHostname,
            controller.signal
          );
          if (controller.signal.aborted) return;
          if (!res) {
            setState({ kind: 'not_found' });
            return;
          }
          if (res.page) {
            setState({
              kind: 'page',
              handle: res.handle,
              displayName: res.displayName,
              avatarUrl: res.avatarUrl,
              page: res.page,
            });
            return;
          }
          setState({ kind: 'profile', profile: res.profile });
          return;
        }
        if (handle && slug) {
          const res = await fetchPublicPage(handle, slug, controller.signal);
          if (controller.signal.aborted) return;
          setState(
            res
              ? {
                  kind: 'page',
                  handle: res.handle,
                  displayName: res.displayName,
                  avatarUrl: res.avatarUrl,
                  page: res.page,
                }
              : { kind: 'not_found' }
          );
          return;
        }
        if (handle) {
          const profile = await fetchPublicProfile(handle, controller.signal);
          if (controller.signal.aborted) return;
          setState(
            profile ? { kind: 'profile', profile } : { kind: 'not_found' }
          );
          return;
        }
        setState({ kind: 'not_found' });
      } catch {
        if (!controller.signal.aborted) setState({ kind: 'error' });
      }
    };

    fireAndForget(run(), 'published-page');
  });

  return (
    <main class="min-h-screen bg-page text-ink">
      <Switch fallback={<NotFoundState />}>
        <Match when={state().kind === 'loading'}>
          <div
            role="status"
            class="mx-auto max-w-3xl px-6 py-16 text-sm text-ink-muted"
          >
            {t('roxAccount.publicPageLoading')}
          </div>
        </Match>
        <Match when={state().kind === 'error'}>
          <div class="mx-auto flex min-h-96 max-w-xl flex-col items-center justify-center gap-3 px-6 py-16 text-center">
            <h1 class="text-xl font-medium">
              {t('roxAccount.publicPageFailed')}
            </h1>
            <p class="text-sm text-ink-muted">
              {t('roxAccount.publicPageFailedText')}
            </p>
          </div>
        </Match>
        <Match when={state().kind === 'page' ? state() : undefined}>
          {(loaded) => {
            const view = () =>
              loaded() as Extract<ReturnType<typeof state>, { kind: 'page' }>;
            return (
              <article class="mx-auto flex max-w-3xl flex-col gap-8 px-6 py-12">
                <header class="flex flex-col gap-4 border-b border-edge-muted pb-6">
                  <div class="flex items-center gap-2 text-sm text-ink-muted">
                    <div class="size-7">
                      <Avatar size="fill">
                        <Show when={view().avatarUrl}>
                          {(url) => <Avatar.Image src={url()} alt="" />}
                        </Show>
                        <Avatar.Fallback>
                          {view().displayName.trim().charAt(0).toUpperCase()}
                        </Avatar.Fallback>
                      </Avatar>
                    </div>
                    <span class="font-medium text-ink">
                      {t('roxAccount.publicPageByAuthor', {
                        name: view().displayName,
                      })}
                    </span>
                    <span>@{view().handle}</span>
                  </div>
                  <div class="flex items-center gap-2">
                    <EntityGlyph kind={view().page.entityKind} />
                    <h1 class="text-3xl font-medium tracking-tight wrap-anywhere text-ink">
                      {view().page.title}
                    </h1>
                  </div>
                  <Show when={view().page.description}>
                    {(desc) => (
                      <p class="text-base leading-relaxed text-ink-muted">
                        {desc()}
                      </p>
                    )}
                  </Show>
                  <div class="flex flex-wrap items-center gap-2">
                    <a
                      href={`/p/${encodeURIComponent(view().handle)}`}
                      class="text-xs font-medium text-accent hover:underline"
                    >
                      {t('roxAccount.publicPageBackToProfile')}
                    </a>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        openExternalUrl(
                          publicPageUrl(
                            view().handle,
                            view().page.slug,
                            view().page.customDomainHostname
                          )
                        )
                      }
                    >
                      <span>{t('roxAccount.publicPageOpen')}</span>
                      <OpenOutsideIcon class="size-3.5" />
                    </Button>
                  </div>
                </header>

                <Show
                  when={view().page.contentSnapshot}
                  fallback={
                    <p class="text-sm text-ink-muted">
                      {t('roxAccount.publicPageNoSnapshot')}
                    </p>
                  }
                >
                  {(snapshot) => <SafeSnapshotContent snapshot={snapshot()} />}
                </Show>
              </article>
            );
          }}
        </Match>
        <Match when={state().kind === 'profile' ? state() : undefined}>
          {(loaded) => {
            const view = () =>
              (
                loaded() as Extract<
                  ReturnType<typeof state>,
                  { kind: 'profile' }
                >
              ).profile;
            const links = () =>
              view().links.filter((link) => isSafeProfileUrl(link.url));
            return (
              <article class="mx-auto flex max-w-2xl flex-col gap-8 px-6 py-12">
                <header class="flex flex-col items-center gap-3 text-center">
                  <div class="size-24">
                    <Avatar size="fill" highlightEdge>
                      <Show when={view().avatarUrl}>
                        {(url) => <Avatar.Image src={url()} alt="" />}
                      </Show>
                      <Avatar.Fallback>
                        {view().displayName.trim().charAt(0).toUpperCase()}
                      </Avatar.Fallback>
                    </Avatar>
                  </div>
                  <h1 class="text-2xl font-medium tracking-tight text-ink">
                    {view().displayName}
                  </h1>
                  <p class="text-sm text-ink-muted">@{view().handle}</p>
                  <Show when={view().bio}>
                    {(bio) => (
                      <p class="max-w-md whitespace-pre-line text-base leading-relaxed text-ink">
                        {bio()}
                      </p>
                    )}
                  </Show>
                  <Show when={links().length > 0}>
                    <ul class="flex flex-wrap justify-center gap-2 pt-2">
                      <For each={links()}>
                        {(link) => (
                          <li>
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              onClick={() => openExternalUrl(link.url)}
                            >
                              <span>{link.label || link.url}</span>
                              <OpenOutsideIcon class="size-3.5" />
                            </Button>
                          </li>
                        )}
                      </For>
                    </ul>
                  </Show>
                </header>

                <section class="flex flex-col gap-3">
                  <h2 class="text-sm font-medium text-ink">
                    {t('roxAccount.publicPagesHeading')}
                  </h2>
                  <For
                    each={view().pages}
                    fallback={
                      <p class="text-sm text-ink-muted">
                        {t('roxAccount.publicProfileEmptyPages')}
                      </p>
                    }
                  >
                    {(page) => (
                      <a
                        href={`/p/${encodeURIComponent(view().handle)}/${encodeURIComponent(page.slug)}`}
                        class="flex items-start gap-3 rounded-xl border border-card-line bg-card-fill px-4 py-3 transition hover:bg-active"
                      >
                        <EntityGlyph kind={page.entityKind} />
                        <div class="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span class="font-medium text-ink">{page.title}</span>
                          <Show when={page.description}>
                            {(desc) => (
                              <span class="text-sm text-ink-muted">
                                {desc()}
                              </span>
                            )}
                          </Show>
                        </div>
                      </a>
                    )}
                  </For>
                </section>

                <Show when={view().channels.length > 0}>
                  <section class="flex flex-col gap-3">
                    <h2 class="text-sm font-medium text-ink">
                      {t('roxAccount.profileChannelsSection')}
                    </h2>
                    <ul class="flex flex-col gap-2">
                      <For each={view().channels}>
                        {(channel) => (
                          <li class="flex flex-col gap-0.5 rounded-xl border border-card-line bg-card-fill px-4 py-3">
                            <span class="font-medium text-ink">
                              {channel.title}
                            </span>
                            <Show when={channel.description}>
                              {(desc) => (
                                <span class="text-sm text-ink-muted">
                                  {desc()}
                                </span>
                              )}
                            </Show>
                          </li>
                        )}
                      </For>
                    </ul>
                  </section>
                </Show>

                <footer class="pt-4 text-center text-xs text-ink-muted">
                  <button
                    type="button"
                    class="hover:underline"
                    onClick={() =>
                      openExternalUrl(publicProfileUrl(view().handle))
                    }
                  >
                    rox.one/@{view().handle}
                  </button>
                </footer>
              </article>
            );
          }}
        </Match>
      </Switch>
    </main>
  );
}
