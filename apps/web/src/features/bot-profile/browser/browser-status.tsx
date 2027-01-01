// The card, its states and how each request ends are ported from OpenBot's
// help-request card (CopilotKit/OpenBot, MIT; see ./LICENSE).
import { t } from '@app/lib/i18n';
import DoneIcon from '@icon/system/regular/check-circle.svg';
import DesktopIcon from '@icon/system/regular/desktop.svg';
import GlobeIcon from '@icon/system/regular/globe.svg';
import WarningIcon from '@icon/system/regular/warning.svg';
import CloseIcon from '@icon/system/regular/x.svg';
import { Button } from '@ui';
import {
  createMemo,
  createSignal,
  createUniqueId,
  Match,
  Show,
  Switch,
} from 'solid-js';
import { Portal } from 'solid-js/web';
import type { BrowserSource } from '../context/bot-profile-context';
import {
  type BrowserSession,
  followRequest,
  type HelpRequest,
  type HelpStatus,
  requestOpen,
} from './browser';
import { type BrowserControl, createBrowserControl } from './browser-control';
import {
  BrowserDialog,
  CancelRequestButton,
  ControlButton,
  ControlProblemLine,
  HolderBadge,
  RequestText,
  StopButton,
} from './browser-dialog';
import { BrowserPanel } from './browser-panel';
import { BrowserScreen } from './browser-screen';

/** The bot waits for its owner: what it needs, its screen and taking over. */
function HelpCard(props: {
  source: BrowserSource;
  control: BrowserControl;
  botName: string;
  /** The screen is in the full-size view, or the person hid it. */
  covered: boolean;
  onOpen(): void;
}) {
  const titleId = createUniqueId();
  return (
    <section
      aria-labelledby={titleId}
      class="grid min-w-0 gap-3 rounded-xl border border-(color:--card-line,var(--color-edge)) bg-(--card-fill,var(--color-surface)) px-4 py-3"
    >
      <div class="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <h3
          id={titleId}
          class="min-w-0 text-sm font-medium break-words text-ink"
        >
          {t('botBrowser.needsYou', { name: props.botName })}
        </h3>
        <HolderBadge control={props.control} botName={props.botName} />
      </div>
      <RequestText control={props.control} />
      <Show when={!props.covered}>
        <BrowserScreen
          class="h-56 rounded-lg border border-edge-muted mobile:h-40"
          source={props.source}
          control={props.control}
          botName={props.botName}
          onTouch={props.onOpen}
        />
      </Show>
      <ControlProblemLine control={props.control} />
      <div class="flex flex-wrap items-center gap-2">
        <ControlButton control={props.control} onTaken={props.onOpen} />
        <Button size="sm" variant="secondary" onClick={() => props.onOpen()}>
          {t('botBrowser.open')}
        </Button>
        <CancelRequestButton control={props.control} />
        <StopButton control={props.control} botName={props.botName} />
      </div>
    </section>
  );
}

function endedTitle(status: HelpStatus): string {
  if (status === 'completed') return t('botBrowser.ended_completed');
  if (status === 'cancelled') return t('botBrowser.ended_cancelled');
  if (status === 'expired') return t('botBrowser.ended_expired');
  return t('botBrowser.ended_interrupted');
}

/** The request once it is over: one line with what came of it. */
function HelpEnded(props: { request: HelpRequest; onDismiss(): void }) {
  return (
    <section
      aria-label={t('botBrowser.requestEnded')}
      class="flex min-w-0 items-center gap-2 rounded-xl border border-(color:--card-line,var(--color-edge)) bg-(--card-fill,var(--color-surface)) py-1.5 pr-1.5 pl-3 text-sm"
    >
      <Show
        when={props.request.status === 'completed'}
        fallback={<WarningIcon class="size-4 shrink-0 text-ink-muted" />}
      >
        <DoneIcon class="size-4 shrink-0 text-success" />
      </Show>
      <p role="status" class="min-w-0 flex-1 break-words text-ink">
        {endedTitle(props.request.status)}{' '}
        <span class="text-ink-muted">
          {t('botBrowser.asked', { reason: props.request.reason })}
        </span>
      </p>
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label={t('botBrowser.dismiss')}
        onClick={() => props.onDismiss()}
      >
        <CloseIcon class="size-4" />
      </Button>
    </section>
  );
}

/** The bot has a browser or a computer open: which site, its screen in a chat, and the way
 *  to the full-size view. */
function LiveRow(props: {
  source: BrowserSource;
  session: BrowserSession;
  control: BrowserControl;
  botName: string;
  /** Only where the screen can show in the row itself. */
  screen?: { shown: boolean; onToggle(): void };
  /** The full-size view shows the screen, so the row doesn't. */
  covered: boolean;
  onOpen(): void;
}) {
  const text = () => {
    if (props.session.state === 'taken') return props.control.words.rowHeld();
    if (props.session.state === 'waiting')
      return t('botBrowser.needsYou', { name: props.botName });
    return props.control.words.rowOpen(props.botName);
  };
  return (
    <section
      aria-label={props.control.words.title(props.botName)}
      class="grid min-w-0 gap-1 rounded-xl border border-(color:--card-line,var(--color-edge)) bg-(--card-fill,var(--color-surface)) py-1.5 pr-1.5 pl-3"
    >
      <div class="flex min-w-0 flex-wrap items-center gap-2 text-sm">
        <Show
          when={props.control.machine === 'computer'}
          fallback={<GlobeIcon class="size-4 shrink-0 text-ink-muted" />}
        >
          <DesktopIcon class="size-4 shrink-0 text-ink-muted" />
        </Show>
        <p class="min-w-0 flex-1 basis-40 break-words text-ink">
          {text()}
          <Show when={props.session.host}>
            {(host) => (
              <span class="ph-no-capture text-ink-muted"> · {host()}</span>
            )}
          </Show>
        </p>
        <Show when={props.control.held()}>
          <ControlButton control={props.control} />
        </Show>
        <Show when={props.screen}>
          {(screen) => (
            <Button
              size="sm"
              variant="ghost"
              aria-expanded={screen().shown}
              onClick={() => screen().onToggle()}
            >
              {screen().shown
                ? t('botBrowser.hideScreen')
                : t('botBrowser.showScreen')}
            </Button>
          )}
        </Show>
        <Show when={props.screen}>
          <StopButton control={props.control} botName={props.botName} />
        </Show>
        <Button size="sm" variant="secondary" onClick={() => props.onOpen()}>
          {props.control.words.open()}
        </Button>
      </div>
      <Show when={props.screen?.shown && !props.covered}>
        <BrowserScreen
          class="mr-1.5 mb-1.5 h-56 rounded-lg border border-edge-muted mobile:h-40"
          glance
          onWatch={props.onOpen}
          source={props.source}
          control={props.control}
          botName={props.botName}
          onTouch={props.onOpen}
        />
      </Show>
      <ControlProblemLine control={props.control} />
    </section>
  );
}

/**
 * A bot's browser, or its computer, where its owner meets the bot. While it is open: a row that
 * leads to its screen. In a chat (`withRequests`), the row shows the screen
 * itself until the person hides it, and a request for help is a card until it
 * is answered, then one line. With room `beside` the chat, the screen and the
 * request are there instead. Nothing where there is no browser.
 */
export function BrowserStatus(props: {
  source: BrowserSource;
  botName: string;
  withRequests?: boolean;
  /** Where the screen goes beside the chat, while there is room for it. */
  beside?: HTMLElement;
}) {
  const control = createBrowserControl(props.source);
  const [open, setOpen] = createSignal(false);
  const [dismissed, setDismissed] = createSignal<string>();
  // By browser: the next one the bot opens shows itself again.
  const [hiddenId, setHiddenId] = createSignal<string>();
  const screenShown = () => control.session()?.id !== hiddenId();
  const toggleScreen = () =>
    setHiddenId(screenShown() ? control.session()?.id : undefined);
  const beside = () =>
    control.session() && props.source.showsScreen && screenShown()
      ? props.beside
      : undefined;

  const followed = createMemo((before: HelpRequest | undefined) =>
    followRequest(before, props.source.browser.data(), control.answered())
  );
  const request = () => (props.withRequests ? followed() : undefined);
  const asking = () => requestOpen(request());
  const ended = () => {
    const current = request();
    return current && !requestOpen(current) && current.id !== dismissed()
      ? current
      : undefined;
  };

  return (
    <>
      <Show when={ended()}>
        {(over) => (
          <HelpEnded
            request={over()}
            onDismiss={() => setDismissed(over().id)}
          />
        )}
      </Show>
      <Switch>
        <Match when={beside()} keyed>
          {(mount) => (
            <Portal
              mount={mount}
              ref={(element) => {
                element.style.display = 'contents';
              }}
            >
              <BrowserPanel
                source={props.source}
                control={control}
                botName={props.botName}
                covered={open()}
                onExpand={() => setOpen(true)}
                onHide={toggleScreen}
              />
            </Portal>
          )}
        </Match>
        <Match when={asking()}>
          <HelpCard
            source={props.source}
            control={control}
            botName={props.botName}
            covered={open() || !screenShown()}
            onOpen={() => setOpen(true)}
          />
        </Match>
        <Match when={control.session()}>
          {(session) => (
            <LiveRow
              source={props.source}
              session={session()}
              control={control}
              botName={props.botName}
              screen={
                props.withRequests && props.source.showsScreen
                  ? {
                      shown: screenShown(),
                      onToggle: toggleScreen,
                    }
                  : undefined
              }
              covered={open()}
              onOpen={() => setOpen(true)}
            />
          )}
        </Match>
      </Switch>
      {/* Stays while the browser closes, so the person is told so. */}
      <BrowserDialog
        open={open()}
        onClose={() => setOpen(false)}
        source={props.source}
        control={control}
        botName={props.botName}
      />
    </>
  );
}
