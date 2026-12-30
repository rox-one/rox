import { formatLocale, t } from '@app/lib/i18n';
import { RoxMark } from '@core/component/RoxMark';
import { UserIcon } from '@core/component/UserIcon';
import { useUserId } from '@core/context/user';
import OpenIcon from '@icon/system/regular/arrow-square-out.svg';
import CaretRightIcon from '@icon/system/regular/caret-right.svg';
import TokensIcon from '@icon/system/regular/chart-bar.svg';
import CopyIcon from '@icon/system/regular/copy.svg';
import MailIcon from '@icon/system/regular/envelope-simple.svg';
import GlobeIcon from '@icon/system/regular/globe.svg';
import DiskIcon from '@icon/system/regular/hard-drives.svg';
import LockIcon from '@icon/system/regular/lock-simple.svg';
import ShieldIcon from '@icon/system/regular/shield-check.svg';
import { Avatar, Button, CopyButton, cn } from '@ui';
import { type Component, createSignal, type JSX, Show } from 'solid-js';
import { match } from 'ts-pattern';
import { SettingsCard } from '../primitives';
import { createEntrance } from '../primitives/entrance';
import { copyText } from './copy-text';
import type { OverviewTab } from './Overview';
import { PublicProfileWindow } from './PublicProfileWindow';
import { publicProfileUrl } from './public-profile';
import type {
  MailProvisionStatus,
  OverviewSnapshot,
  ProfilePrivacySnapshot,
} from './types';
import { formatBytes } from './types';

const mailStatusText = (status: MailProvisionStatus): string =>
  match(status)
    .with('reserved', () => t('roxAccount.overviewMailStatusReserved'))
    .with('inbound_ready_outbound_pending', () =>
      t('roxAccount.overviewMailStatusInboundReady')
    )
    .with('send_ready', () => t('roxAccount.overviewMailStatusSendReady'))
    .with('setup_required', () =>
      t('roxAccount.overviewMailStatusSetupRequired')
    )
    .exhaustive();

/** One fact about the account, which opens the page that changes it. */
function Fact(props: {
  icon: Component<{ class?: string }>;
  label: string;
  value: JSX.Element;
  attention?: boolean;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      data-enter
      class="group flex min-w-0 items-center gap-3 rounded-xl border border-card-line bg-card-fill px-3 py-3 text-left outline-none transition-colors duration-150 hover:bg-card-hover focus-visible:ring-2 focus-visible:ring-accent motion-reduce:transition-none"
      onClick={() => props.onOpen()}
    >
      <span
        class={cn(
          'flex size-9 shrink-0 items-center justify-center rounded-lg',
          props.attention
            ? 'bg-failure-bg text-failure'
            : 'bg-accent-bg text-accent'
        )}
      >
        <props.icon class="size-5" />
      </span>
      <span class="flex min-w-0 flex-1 flex-col">
        <span class="text-sm text-ink-muted">{props.label}</span>
        <span
          class={cn(
            'text-sm wrap-break-word',
            props.attention ? 'text-failure' : 'text-ink'
          )}
        >
          {props.value}
        </span>
      </span>
      <CaretRightIcon class="size-4 shrink-0 text-ink-extra-muted transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none" />
    </button>
  );
}

function HeroPicture(props: { name: string; avatarUrl?: string }) {
  const userId = useUserId();
  return (
    <div class="size-24 shrink-0 rounded-full ring-4 ring-surface">
      <Show
        when={userId()}
        keyed
        fallback={
          <Avatar size="fill" highlightEdge>
            <Show when={props.avatarUrl}>
              {(url) => <Avatar.Image src={url()} alt="" />}
            </Show>
            <Avatar.Fallback>
              {props.name.trim().charAt(0).toUpperCase()}
            </Avatar.Fallback>
          </Avatar>
        }
      >
        {(id) => (
          <UserIcon
            id={id}
            isDeleted={false}
            size="fill"
            suppressClick
            showTooltip={false}
          />
        )}
      </Show>
    </div>
  );
}

/** The account as other people meet it, and the state of what protects it. */
export function ProfileHero(props: {
  overview: OverviewSnapshot;
  /** The editable profile once it has loaded; it follows a save at once. */
  profile?: ProfilePrivacySnapshot;
  /** What they used lately, or that it is still being read. */
  tokens?: JSX.Element;
  onNavigateTab?: (tab: OverviewTab) => void;
}) {
  let root!: HTMLDivElement;
  createEntrance(() => root);
  const [windowOpen, setWindowOpen] = createSignal(false);

  const name = () => props.profile?.displayName ?? props.overview.displayName;
  const handle = () => props.profile?.handle ?? props.overview.handle;
  const bio = () => props.profile?.bio ?? props.overview.publicBio;
  const isPublic = () =>
    (props.profile?.visibility ?? props.overview.profileVisibility) ===
    'public';
  const usedBytes = () =>
    props.overview.storage.usedPersonalBytes +
    props.overview.storage.teamUsedFromMyShareBytes;

  return (
    <div ref={root}>
      <SettingsCard>
        <div class="flex flex-col">
          <div class="relative h-24 overflow-hidden bg-accent-bg">
            <RoxMark
              monochrome
              class="pointer-events-none absolute -top-8 right-4 size-44 text-accent opacity-15"
            />
          </div>
          <div class="flex flex-col gap-5 px-4 pb-4 @[460px]:px-6 @[460px]:pb-6">
            <div class="-mt-12 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
              <HeroPicture name={name()} avatarUrl={props.profile?.avatarUrl} />
              <div class="flex flex-wrap items-center gap-2">
                <Show when={props.overview.needsSetup}>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => props.onNavigateTab?.('Security & Devices')}
                  >
                    {t('roxAccount.overviewActionFinishSetup')}
                  </Button>
                </Show>
                <Show when={handle()}>
                  <CopyButton
                    variant="secondary"
                    size="icon-sm"
                    icon={<CopyIcon class="size-4" />}
                    aria-label={t('roxAccount.publicPageCopy')}
                    tooltip={t('roxAccount.publicPageCopy')}
                    copiedTooltip={t('roxAccount.copied')}
                    onClick={() => copyText(publicProfileUrl(handle()))}
                  />
                  <Button
                    variant={
                      props.overview.needsSetup ? 'secondary' : 'primary'
                    }
                    size="sm"
                    onClick={() => setWindowOpen(true)}
                  >
                    <OpenIcon class="size-4" />
                    {t('roxAccount.publicPageOpen')}
                  </Button>
                </Show>
              </div>
            </div>

            <div data-enter class="flex min-w-0 flex-col gap-2">
              <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h2 class="ph-no-capture min-w-0 text-2xl font-medium tracking-tight wrap-anywhere text-ink">
                  {name()}
                </h2>
                <span
                  class={cn(
                    'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium',
                    isPublic()
                      ? 'bg-success-bg text-success-ink'
                      : 'bg-active text-ink-muted'
                  )}
                >
                  <Show
                    when={isPublic()}
                    fallback={<LockIcon class="size-3.5" />}
                  >
                    <GlobeIcon class="size-3.5" />
                  </Show>
                  {isPublic()
                    ? t('roxAccount.overviewProfilePublic')
                    : t('roxAccount.overviewProfilePrivate')}
                </span>
              </div>
              <p class="ph-no-capture flex flex-wrap gap-x-3 text-sm wrap-anywhere text-ink-muted">
                <Show when={handle()}>
                  <span>@{handle()}</span>
                </Show>
                <span>{props.overview.roxEmail}</span>
              </p>
              <Show when={bio()}>
                {(text) => (
                  <p class="ph-no-capture max-w-xl text-base leading-relaxed whitespace-pre-line wrap-anywhere text-ink">
                    {text()}
                  </p>
                )}
              </Show>
            </div>

            <div class="grid gap-2 @[620px]:grid-cols-2">
              <Fact
                icon={ShieldIcon}
                label={t('roxAccount.overviewPasskeyLabel')}
                attention={props.overview.passkeyCount === 0}
                value={
                  props.overview.passkeyCount > 0
                    ? t('roxAccount.overviewPasskeyProtected', {
                        count: props.overview.passkeyCount,
                      })
                    : t('roxAccount.overviewPasskeyMissing')
                }
                onOpen={() => props.onNavigateTab?.('Security & Devices')}
              />
              <Fact
                icon={MailIcon}
                label={t('roxAccount.overviewMailboxLabel')}
                value={mailStatusText(props.overview.mailStatus)}
                onOpen={() => props.onNavigateTab?.('Email')}
              />
              <Fact
                icon={DiskIcon}
                label={t('roxAccount.heroDiskLabel')}
                value={t('roxAccount.storageUsedOf', {
                  used: formatBytes(usedBytes(), formatLocale()),
                  total: formatBytes(
                    props.overview.storage.quotaBytes,
                    formatLocale()
                  ),
                })}
                onOpen={() => props.onNavigateTab?.('Drive Storage')}
              />
              <Show when={props.tokens}>
                {(tokens) => (
                  <Fact
                    icon={TokensIcon}
                    label={t('roxAccount.heroTokensLabel')}
                    value={tokens()}
                    onOpen={() => props.onNavigateTab?.('Token Usage')}
                  />
                )}
              </Show>
            </div>
          </div>
        </div>
      </SettingsCard>
      <PublicProfileWindow
        handle={handle()}
        open={windowOpen()}
        onOpenChange={setWindowOpen}
      />
    </div>
  );
}
