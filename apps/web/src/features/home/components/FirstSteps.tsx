import {
  connectionIcon,
  connectionName,
} from '@app/features/work-connections/components/connection-identity';
import type {
  WorkConnection,
  WorkConnectionId,
} from '@app/features/work-connections/core/work';
import { type TranslationKey, t } from '@app/lib/i18n';
import {
  isAllowedHandle,
  mailboxAddress,
  ROX_MAIL_DOMAIN,
} from '@core/constant/mailbox-handle';
import CheckIcon from '@icon/system/regular/check.svg';
import GitBranchIcon from '@icon/system/regular/git-branch.svg';
import UploadIcon from '@icon/system/regular/upload-simple.svg';
import { Button, cn } from '@ui';
import { createSignal, createUniqueId, For, type JSX, Show } from 'solid-js';
import {
  FIRST_STEPS,
  type FirstStep,
  STEP_CONNECTIONS,
} from '../core/first-steps';

const STEP: Record<
  FirstStep,
  { name: TranslationKey; tone: string; line: string }
> = {
  address: {
    name: 'home.stepsAddress',
    tone: 'bg-blue-bg text-blue-ink',
    line: 'bg-blue-bg',
  },
  storage: {
    name: 'home.stepsStorage',
    tone: 'bg-green-bg text-green-ink',
    line: 'bg-green-bg',
  },
  agents: {
    name: 'home.stepsAgents',
    tone: 'bg-violet-bg text-violet-ink',
    line: 'bg-violet-bg',
  },
  code: {
    name: 'home.stepsCode',
    tone: 'bg-orange-bg text-orange-ink',
    line: 'bg-orange-bg',
  },
};

/** One step: its number, a picture of what it gives and the way to do it. */
function Step(props: {
  step: FirstStep;
  done: boolean;
  title: string;
  text?: string;
  picture: JSX.Element;
  children: JSX.Element;
}) {
  const look = () => STEP[props.step];
  return (
    <li
      class="flex w-[85%] min-w-0 shrink-0 snap-start flex-col @lg/steps:w-auto"
      data-done={props.done || undefined}
    >
      <p class="flex items-center gap-2 pb-2 text-sm text-ink">
        <span
          class={cn(
            'flex size-7 items-center justify-center rounded-full font-semibold tabular-nums',
            look().tone
          )}
        >
          <Show
            when={props.done}
            fallback={FIRST_STEPS.indexOf(props.step) + 1}
          >
            <CheckIcon class="size-4" aria-hidden="true" />
            <span class="sr-only">{t('home.stepsDone')}</span>
          </Show>
        </span>
        {t(look().name)}
        <span
          aria-hidden="true"
          class={cn('h-0.5 min-w-4 flex-1 rounded-full', look().line)}
        />
      </p>
      <div class="flex min-w-0 flex-1 flex-col gap-3 rounded-2xl border border-edge-muted bg-panel p-3 mercury:bg-(--color-card)">
        <div
          aria-hidden="true"
          class={cn(
            'flex h-28 items-center justify-center overflow-hidden rounded-xl px-3',
            look().tone
          )}
        >
          {props.picture}
        </div>
        <h3 class="px-1 text-base font-medium text-ink">{props.title}</h3>
        <Show when={props.text}>
          <p class="px-1 text-sm text-ink-muted">{props.text}</p>
        </Show>
        <div class="mt-auto px-1 pb-1">{props.children}</div>
      </div>
    </li>
  );
}

function AddressStep(props: {
  address: string | undefined;
  /** False until it is known whether the person has an address. */
  known: boolean;
  onClaim: (handle: string) => Promise<void>;
  onOpenMail: () => void;
}) {
  const hint = createUniqueId();
  const [name, setName] = createSignal('');
  const [busy, setBusy] = createSignal(false);
  const handle = () => name().trim().toLowerCase();
  const shown = () => props.address ?? (handle() || t('home.stepsNameSample'));
  const wrong = () => handle() !== '' && !isAllowedHandle(handle());
  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    if (busy() || !isAllowedHandle(handle())) return;
    setBusy(true);
    await props.onClaim(handle());
    setBusy(false);
  };
  return (
    <Step
      step="address"
      done={Boolean(props.address)}
      title={t(
        props.address ? 'home.stepsAddressYours' : 'home.stepsAddressTitle'
      )}
      text={t('home.stepsAddressText')}
      picture={
        <div class="ph-no-capture max-w-full -rotate-2 rounded-xl bg-panel px-4 py-3 shadow-md">
          <p class="truncate text-sm font-semibold text-ink">
            {mailboxAddress(shown())}
          </p>
          <p class="truncate text-xs text-ink-muted">
            {`${ROX_MAIL_DOMAIN}/@${shown()}`}
          </p>
        </div>
      }
    >
      <Show
        when={!props.address}
        fallback={
          <Button
            variant="secondary"
            class="w-full"
            onClick={() => props.onOpenMail()}
          >
            {t('home.openMail')}
          </Button>
        }
      >
        <form onSubmit={submit} class="flex flex-col gap-1.5">
          <div class="flex min-w-0 items-center gap-1 rounded-xl border border-edge bg-input p-1 pl-3 focus-within:border-edge-focus">
            <input
              type="text"
              autocomplete="username"
              autocapitalize="none"
              spellcheck={false}
              maxLength={32}
              aria-label={t('home.stepsAddressLabel')}
              aria-invalid={wrong() || undefined}
              aria-describedby={wrong() ? hint : undefined}
              placeholder={t('home.stepsNameSample')}
              value={name()}
              disabled={busy() || !props.known}
              onInput={(event) => setName(event.currentTarget.value)}
              class="ph-no-capture min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink-placeholder touch:text-base"
            />
            <span class="shrink-0 text-sm text-ink-muted" translate="no">
              {`@${ROX_MAIL_DOMAIN}`}
            </span>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={busy() || !isAllowedHandle(handle())}
            >
              {t('home.stepsClaim')}
            </Button>
          </div>
          <Show when={wrong()}>
            <p id={hint} role="alert" class="text-xs text-ink-muted">
              {t('uiControls.mailboxNameRules')}
            </p>
          </Show>
        </form>
      </Show>
    </Step>
  );
}

function Connections(props: {
  ids: readonly WorkConnectionId[];
  connections: readonly WorkConnection[];
  onConnect: (id: WorkConnectionId) => void;
}) {
  const stateOf = (id: WorkConnectionId) =>
    props.connections.find((connection) => connection.id === id)?.state;
  return (
    <ul class="divide-y divide-edge-muted">
      <For each={props.ids}>
        {(id) => (
          <li class="flex items-center gap-2 py-1.5 text-sm text-ink">
            <span aria-hidden="true" class="shrink-0 [&_svg]:size-5">
              {connectionIcon(id)}
            </span>
            <span class="min-w-0 flex-1 truncate">{connectionName(id)}</span>
            <Show
              when={stateOf(id) !== 'connected'}
              fallback={
                <span class="text-sm text-success-ink">
                  {t('home.factoryConnected')}
                </span>
              }
            >
              <Button
                variant="secondary"
                size="sm"
                aria-label={t('home.factoryConnect', {
                  name: connectionName(id),
                })}
                onClick={() => props.onConnect(id)}
              >
                {t('home.stepsConnect')}
              </Button>
            </Show>
          </li>
        )}
      </For>
    </ul>
  );
}

const LOGOS = {
  agents: [...STEP_CONNECTIONS.agents, 'cursor'],
  code: STEP_CONNECTIONS.code,
} as const satisfies Record<string, readonly WorkConnectionId[]>;

/** The marks of what a step connects, fanned like cards. */
function Logos(props: { ids: readonly WorkConnectionId[] }) {
  return (
    <div class="flex items-center">
      <For each={props.ids}>
        {(id, index) => (
          <span
            class={cn(
              '-mx-1 flex size-14 items-center justify-center rounded-2xl bg-panel text-ink shadow-md [&_svg]:size-7',
              index() % 2 === 0 ? '-rotate-6' : 'z-1 rotate-3'
            )}
          >
            {connectionIcon(id)}
          </span>
        )}
      </For>
    </div>
  );
}

/**
 * Four things that make Rox the person's own, each done on the spot. Where
 * they don't stand side by side they are one row to swipe, so that the work
 * below stays near.
 */
export function FirstSteps(props: {
  done: Record<FirstStep, boolean>;
  address: string | undefined;
  addressKnown: boolean;
  /** How much the account holds, as in "1 TB"; undefined while unknown. */
  space: string | undefined;
  connections: readonly WorkConnection[];
  onClaim: (handle: string) => Promise<void>;
  onOpenMail: () => void;
  onUpload: () => void;
  onConnect: (id: WorkConnectionId) => void;
}) {
  return (
    <ol class="flex snap-x snap-mandatory gap-x-3 gap-y-5 overflow-x-auto scrollbar-hidden @lg/steps:grid @lg/steps:grid-cols-2 @lg/steps:overflow-visible @4xl/steps:grid-cols-4">
      <AddressStep
        address={props.address}
        known={props.addressKnown}
        onClaim={props.onClaim}
        onOpenMail={props.onOpenMail}
      />
      <Step
        step="storage"
        done={props.done.storage}
        title={
          props.space
            ? t('home.stepsStorageTitle', { space: props.space })
            : t('home.stepsStorageAny')
        }
        text={t('home.stepsStorageText')}
        picture={
          <Show when={props.space} fallback={<UploadIcon class="size-10" />}>
            <span class="text-6xl font-light tracking-tight">
              {props.space}
            </span>
          </Show>
        }
      >
        <Button
          variant="secondary"
          class="w-full"
          onClick={() => props.onUpload()}
        >
          <UploadIcon class="size-4" aria-hidden="true" />
          {t('create.uploadFiles')}
        </Button>
      </Step>
      <Step
        step="agents"
        done={props.done.agents}
        title={t('home.stepsAgentsTitle')}
        picture={<Logos ids={LOGOS.agents} />}
      >
        <Connections
          ids={STEP_CONNECTIONS.agents}
          connections={props.connections}
          onConnect={props.onConnect}
        />
        <p class="pt-1.5 text-xs text-ink-muted">{t('home.stepsAgentsText')}</p>
      </Step>
      <Step
        step="code"
        done={props.done.code}
        title={t('home.stepsCodeTitle')}
        picture={
          <div class="flex items-center gap-4">
            <Logos ids={LOGOS.code} />
            <GitBranchIcon class="size-10" />
          </div>
        }
      >
        <Connections
          ids={STEP_CONNECTIONS.code}
          connections={props.connections}
          onConnect={props.onConnect}
        />
        <p class="pt-1.5 text-xs text-ink-muted">{t('home.stepsCodeText')}</p>
      </Step>
    </ol>
  );
}
