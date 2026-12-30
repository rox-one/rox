import { t } from '@app/lib/i18n';
import { usePending } from '@app/observability/flow';
import { openExternalUrl } from '@core/util/url';
import ReloadIcon from '@icon/system/regular/arrow-clockwise.svg';
import OpenOutsideIcon from '@icon/system/regular/arrow-square-out.svg';
import CodeIcon from '@icon/system/regular/code.svg';
import CopyIcon from '@icon/system/regular/copy.svg';
import DatabaseIcon from '@icon/system/regular/database.svg';
import FileTextIcon from '@icon/system/regular/file-text.svg';
import GlobeIcon from '@icon/system/regular/globe.svg';
import LockIcon from '@icon/system/regular/lock-simple.svg';
import XIcon from '@icon/system/regular/x.svg';
import { Avatar, Button, CopyButton, Dialog, Panel } from '@ui';
import { Skeleton } from '@ui/components/Skeleton';
import { For, type JSX, Match, Show, Switch } from 'solid-js';
import { useScopedQuery } from './AccountScopeContext';
import { copyText } from './copy-text';
import {
  fetchPublicProfile,
  type PublicProfile,
  publicPageUrl,
  publicProfileUrl,
} from './public-profile';
import { isSafeProfileUrl } from './types';

function PageEntityIcon(props: { kind: string }) {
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

function Message(props: { title: string; text: string; action?: JSX.Element }) {
  return (
    <div class="flex min-h-72 flex-col items-center justify-center gap-3 px-6 py-12 text-center">
      <span class="flex size-12 items-center justify-center rounded-full bg-active text-ink-muted">
        <GlobeIcon class="size-6" />
      </span>
      <p class="text-base font-medium text-ink">{props.title}</p>
      <p class="max-w-96 text-sm text-ink-muted">{props.text}</p>
      {props.action}
    </div>
  );
}

function PageContent(props: { profile: PublicProfile }) {
  const links = () =>
    props.profile.links.filter((link) => isSafeProfileUrl(link.url));
  return (
    <article class="flex flex-col gap-8 px-6 py-8">
      <header class="flex flex-col items-center gap-3 text-center">
        <div class="size-24">
          <Avatar size="fill" highlightEdge>
            <Show when={props.profile.avatarUrl}>
              {(url) => <Avatar.Image src={url()} alt="" />}
            </Show>
            <Avatar.Fallback>
              {props.profile.displayName.trim().charAt(0).toUpperCase()}
            </Avatar.Fallback>
          </Avatar>
        </div>
        <div class="flex min-w-0 max-w-full flex-col gap-1">
          <h2 class="ph-no-capture text-2xl font-medium tracking-tight wrap-anywhere text-ink">
            {props.profile.displayName}
          </h2>
          <p class="ph-no-capture text-sm wrap-anywhere text-ink-muted">
            @{props.profile.handle}
          </p>
        </div>
        <Show when={props.profile.bio}>
          {(bio) => (
            <p class="ph-no-capture max-w-md text-base leading-relaxed whitespace-pre-line wrap-anywhere text-ink">
              {bio()}
            </p>
          )}
        </Show>
        <p class="ph-no-capture text-sm text-ink-muted">
          {(props.profile.showRoxEmail && props.profile.roxEmail) ||
            t('roxAccount.overviewGuestPreviewEmailHidden')}
        </p>
      </header>

      <Show when={links().length > 0}>
        <ul class="flex flex-wrap justify-center gap-2">
          <For each={links()}>
            {(link) => (
              <li class="min-w-0 max-w-full">
                <Button
                  variant="secondary"
                  size="sm"
                  class="max-w-full"
                  onClick={() => openExternalUrl(link.url)}
                >
                  <span class="truncate">{link.label || link.url}</span>
                  <OpenOutsideIcon class="size-3.5" />
                </Button>
              </li>
            )}
          </For>
        </ul>
      </Show>

      <Show when={props.profile.pages.length > 0}>
        <section class="flex flex-col gap-2">
          <h3 class="text-sm font-medium text-ink">
            {t('roxAccount.publicPagesHeading')}
          </h3>
          <ul class="flex flex-col gap-2">
            <For each={props.profile.pages}>
              {(page) => (
                <li>
                  <button
                    type="button"
                    class="flex w-full items-start gap-3 rounded-xl border border-card-line bg-card-fill px-4 py-3 text-left hover:bg-active"
                    onClick={() =>
                      openExternalUrl(
                        publicPageUrl(
                          props.profile.handle,
                          page.slug,
                          page.customDomainHostname
                        )
                      )
                    }
                  >
                    <PageEntityIcon kind={page.entityKind} />
                    <span class="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span class="truncate text-base text-ink">
                        {page.title}
                      </span>
                      <Show when={page.description}>
                        {(description) => (
                          <span class="text-sm text-ink-muted">
                            {description()}
                          </span>
                        )}
                      </Show>
                    </span>
                    <OpenOutsideIcon class="size-3.5 shrink-0 text-ink-muted" />
                  </button>
                </li>
              )}
            </For>
          </ul>
        </section>
      </Show>

      <Show when={props.profile.channels.length > 0}>
        <section class="flex flex-col gap-2">
          <h3 class="text-sm font-medium text-ink">
            {t('roxAccount.profileChannelsSection')}
          </h3>
          <ul class="flex flex-col gap-2">
            <For each={props.profile.channels}>
              {(channel) => (
                <li class="flex flex-col gap-0.5 rounded-xl border border-card-line bg-card-fill px-4 py-3">
                  <span class="text-base text-ink">{channel.title}</span>
                  <Show when={channel.description}>
                    {(description) => (
                      <span class="text-sm text-ink-muted">
                        {description()}
                      </span>
                    )}
                  </Show>
                </li>
              )}
            </For>
          </ul>
        </section>
      </Show>
    </article>
  );
}

/** Mounted only while the window is open, so each opening reads the page anew. */
function Page(props: { handle: string }) {
  const openedAt = Date.now();
  const query = useScopedQuery<{ profile: PublicProfile | null }>(
    () => `public-page:${props.handle}:${openedAt}`,
    async (ctx) => ({
      profile: await fetchPublicProfile(props.handle, ctx.signal),
    })
  );
  usePending('settings.public-profile', () => query.loading());
  const url = () => publicProfileUrl(props.handle);

  return (
    <>
      <Panel.Header class="gap-1.5 px-3 py-2">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t('roxAccount.publicPageReload')}
          tooltip={t('roxAccount.publicPageReload')}
          aria-disabled={query.loading()}
          onClick={() => {
            if (!query.loading()) query.refetch();
          }}
        >
          <ReloadIcon class="size-4" />
        </Button>
        <span class="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-full bg-active px-3 text-sm text-ink">
          <LockIcon class="size-3.5 shrink-0 text-ink-muted" />
          <span class="ph-no-capture truncate">
            {url().replace('https://', '')}
          </span>
        </span>
        <CopyButton
          variant="ghost"
          size="icon-sm"
          aria-label={t('roxAccount.publicPageCopy')}
          tooltip={t('roxAccount.publicPageCopy')}
          copiedTooltip={t('roxAccount.copied')}
          icon={<CopyIcon class="size-4" />}
          onClick={() => copyText(url())}
        />
        <Dialog.CloseButton
          as={Button}
          variant="ghost"
          size="icon-sm"
          aria-label={t('roxAccount.close')}
        >
          <XIcon class="size-4" />
        </Dialog.CloseButton>
      </Panel.Header>
      <Panel.Body scroll>
        <Switch
          fallback={
            <Skeleton.Root
              label={t('roxAccount.publicPageLoading')}
              class="px-6 py-8"
            >
              <Skeleton.Line size="title" width="1/2" />
              <Skeleton.Line size="base" width="1/3" />
              <Skeleton.Line size="base" />
              <Skeleton.Line size="base" width="4/5" />
            </Skeleton.Root>
          }
        >
          <Match when={query.error()}>
            <Message
              title={t('roxAccount.publicPageFailed')}
              text={t('roxAccount.publicPageFailedText')}
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => query.refetch()}
                >
                  {t('common.retry')}
                </Button>
              }
            />
          </Match>
          <Match when={query.data()?.profile}>
            {(profile) => <PageContent profile={profile()} />}
          </Match>
          <Match when={query.data()}>
            <Message
              title={t('roxAccount.publicPageClosed')}
              text={t('roxAccount.publicPageClosedText')}
            />
          </Match>
        </Switch>
      </Panel.Body>
      <Panel.Footer class="px-4 py-2.5 text-xs text-ink-muted">
        {t('roxAccount.overviewGuestPreviewNoSignInEmail')}
      </Panel.Footer>
    </>
  );
}

/**
 * The public page in a window of the app, with an address bar. The site
 * forbids other pages to embed it, so the window draws the same public data a
 * signed-out visitor is served.
 */
export function PublicProfileWindow(props: {
  handle: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  let content: HTMLDivElement | undefined;
  return (
    <Dialog
      contentRef={(element) => {
        content = element;
      }}
      // The window itself takes the focus: on its first button it would open
      // that button's tooltip over the page.
      onOpenAutoFocus={(event) => {
        event.preventDefault();
        content?.focus();
      }}
      open={props.open}
      onOpenChange={props.onOpenChange}
      position="center"
      class="w-160"
      aria-label={t('roxAccount.publicPageTitle')}
    >
      <Panel depth={2} class="max-h-[80dvh] rounded-xl text-ink">
        <Page handle={props.handle} />
      </Panel>
    </Dialog>
  );
}
