// Offering control when the screen is pressed, and asking before leaving with
// it, are ported from OpenBot (CopilotKit/OpenBot, MIT; see ./LICENSE).
import { formatLocale, t } from '@app/lib/i18n';
import { isMobile } from '@core/mobile/isMobile';
import { fireAndForget } from '@core/util/fireAndForget';
import ReloadIcon from '@icon/system/regular/arrow-clockwise.svg';
import CloseIcon from '@icon/system/regular/x.svg';
import { Badge, Button, ConfirmDialog, Dialog } from '@ui';
import {
  createEffect,
  createSignal,
  Match,
  onCleanup,
  Show,
  Switch,
} from 'solid-js';
import type { BrowserSource } from '../context/bot-profile-context';
import { CONTROL_LIMITS, requestOpen } from './browser';
import type { BrowserControl } from './browser-control';
import { BrowserScreen } from './browser-screen';

/** Why the last press did nothing. */
export function ControlProblemLine(props: { control: BrowserControl }) {
  return (
    <Show when={props.control.problem()}>
      {(problem) => (
        <p role="alert" class="text-sm text-failure">
          {props.control.words.problem(problem())}
        </p>
      )}
    </Show>
  );
}

/** Who has the browser, said again to a screen reader as it changes. */
export function HolderBadge(props: {
  control: BrowserControl;
  botName: string;
}) {
  return (
    <span role="status" class="min-w-0">
      <Show when={props.control.session()}>
        {(session) => (
          <Badge
            size="sm"
            variant={session().state === 'working' ? 'outline' : 'accent'}
            class="max-w-full"
          >
            <span class="truncate">
              <Switch
                fallback={t('botBrowser.botHas', { name: props.botName })}
              >
                <Match when={session().state === 'taken'}>
                  {t('botBrowser.youHave')}
                </Match>
                <Match when={session().state === 'waiting'}>
                  {t('botBrowser.waitingOnYou')}
                </Match>
              </Switch>
            </span>
          </Badge>
        )}
      </Show>
    </span>
  );
}

/** Take control or hand back, whichever is the owner's to do. */
export function ControlButton(props: {
  control: BrowserControl;
  onTaken?(): void;
}) {
  const take = async () => {
    if (await props.control.take()) props.onTaken?.();
  };

  return (
    <Show
      when={props.control.held()}
      fallback={
        <Show when={props.control.canTake}>
          <Button
            size="sm"
            variant="primary"
            disabled={props.control.pending()}
            onClick={() => fireAndForget(take(), 'bot-browser')}
          >
            {t('botBrowser.takeControl')}
          </Button>
        </Show>
      }
    >
      <Button
        size="sm"
        variant="primary"
        disabled={props.control.pending()}
        onClick={() => fireAndForget(props.control.handBack(), 'bot-browser')}
      >
        {t('botBrowser.handBack')}
      </Button>
    </Show>
  );
}

/** Asks before closing the browser of a bot in the middle of something. */
function CloseQuestion(props: {
  open: boolean;
  onOpenChange(open: boolean): void;
  control: BrowserControl;
  botName: string;
  onConfirm(): void;
}) {
  return (
    <ConfirmDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={props.control.words.closeQuestion()}
      body={props.control.words.closeDescription(props.botName)}
      confirmLabel={props.control.words.closeMachine()}
      cancelLabel={props.control.words.keepOpen()}
      tone="danger"
      pending={props.control.pending()}
      onConfirm={props.onConfirm}
    />
  );
}

/** Offers control to a person who pressed a screen they only watch. */
export function TakeQuestion(props: {
  open: boolean;
  onOpenChange(open: boolean): void;
  control: BrowserControl;
  botName: string;
}) {
  const take = async () => {
    await props.control.take();
    props.onOpenChange(false);
  };
  return (
    <ConfirmDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('botBrowser.takeQuestion')}
      body={props.control.words.takeDescription(props.botName)}
      confirmLabel={t('botBrowser.takeControl')}
      cancelLabel={t('botBrowser.notNow')}
      pending={props.control.pending()}
      onConfirm={() => fireAndForget(take(), 'bot-browser')}
    />
  );
}

/** Only a bot in the middle of something loses it with its browser. */
const losesWork = (control: BrowserControl) =>
  control.session()?.state !== 'waiting' && !control.held();

/** Closes the bot's browser or computer from the place that shows it. */
export function StopButton(props: {
  control: BrowserControl;
  botName: string;
}) {
  const [asking, setAsking] = createSignal(false);
  const stop = async () => {
    await props.control.close();
    setAsking(false);
  };
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        disabled={props.control.pending()}
        onClick={() => {
          if (losesWork(props.control)) setAsking(true);
          else fireAndForget(stop(), 'bot-browser');
        }}
      >
        {t('botBrowser.stop')}
      </Button>
      <CloseQuestion
        open={asking()}
        onOpenChange={setAsking}
        control={props.control}
        botName={props.botName}
        onConfirm={() => fireAndForget(stop(), 'bot-browser')}
      />
    </>
  );
}

/** Turns the request down, or gives the browser back from any page. */
export function CancelRequestButton(props: { control: BrowserControl }) {
  return (
    <Show
      when={
        // A computer has no login to leave unsaved.
        (props.control.held() && props.control.machine === 'browser') ||
        requestOpen(props.control.session()?.request)
      }
    >
      <Button
        size="sm"
        variant="ghost"
        disabled={props.control.pending()}
        onClick={() => fireAndForget(props.control.cancel(), 'bot-browser')}
      >
        {props.control.held()
          ? t('botBrowser.handBackUnsaved')
          : t('botBrowser.cancelRequest')}
      </Button>
    </Show>
  );
}

const timeOf = (at: string) =>
  new Intl.DateTimeFormat(formatLocale(), {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(at));

/** What the owner has to know before they use the computer, and how long it
 *  stays on. */
function ComputerText(props: { control: BrowserControl }) {
  return (
    <div class="grid min-w-0 gap-0.5 text-sm text-ink-muted empty:hidden">
      <Switch>
        <Match when={props.control.held()}>
          <p>{t('botComputer.limits')}</p>
        </Match>
        <Match when={props.control.lost()}>
          <p role="status">{t('botComputer.lost')}</p>
        </Match>
      </Switch>
      <Show when={props.control.session()?.closesAt}>
        {(closesAt) => (
          <p>{t('botComputer.turnsOff', { time: timeOf(closesAt()) })}</p>
        )}
      </Show>
    </div>
  );
}

/** What the owner has to know now: what the bot asked for and how long there
 *  is to do it, or how long the computer stays on. */
export function RequestText(props: { control: BrowserControl }) {
  return (
    <Show
      when={props.control.machine === 'computer'}
      fallback={<BrowserText control={props.control} />}
    >
      <ComputerText control={props.control} />
    </Show>
  );
}

/** What the bot asked for, and how long there is to do it. */
function BrowserText(props: { control: BrowserControl }) {
  const request = () => {
    const current = props.control.session()?.request;
    return current && requestOpen(current) ? current : undefined;
  };

  return (
    <div class="grid min-w-0 gap-0.5 empty:hidden">
      <Show when={request()}>
        {(open) => (
          <p class="text-sm break-words whitespace-pre-wrap text-ink">
            {open().reason}
          </p>
        )}
      </Show>
      <Switch>
        <Match when={props.control.held()}>
          <p class="text-sm text-ink-muted">
            {t('botBrowser.limits', {
              idle: CONTROL_LIMITS.idleMinutes,
              total: CONTROL_LIMITS.totalMinutes,
            })}
          </p>
        </Match>
        <Match when={props.control.lost()}>
          <p role="status" class="text-sm text-ink-muted">
            {t('botBrowser.lost', {
              idle: CONTROL_LIMITS.idleMinutes,
              total: CONTROL_LIMITS.totalMinutes,
            })}
          </p>
        </Match>
        <Match when={request()}>
          {(open) => (
            <p class="text-sm text-ink-muted">
              {t('botBrowser.waitsUntil', { time: timeOf(open().expiresAt) })}
            </p>
          )}
        </Match>
      </Switch>
    </div>
  );
}

/** A bot's browser or computer over the whole window, where the owner can take control. */
export function BrowserDialog(props: {
  open: boolean;
  onClose(): void;
  source: BrowserSource;
  control: BrowserControl;
  botName: string;
}) {
  const [round, setRound] = createSignal(0);
  const [offering, setOffering] = createSignal(false);
  const [leaving, setLeaving] = createSignal(false);
  const [closing, setClosing] = createSignal(false);
  const site = () => props.control.session()?.host;

  const asking = () => offering() || leaving() || closing();
  const stopAsking = () => {
    setOffering(false);
    setLeaving(false);
    setClosing(false);
  };
  // On a phone a question is a drawer, which this dialog takes for the page
  // behind it: it would keep the focus and close at the first tap on an answer.
  // The answer's tap still counts as one outside until it is over.
  const [stacked, setStacked] = createSignal(false);
  createEffect(() => {
    if (asking()) {
      setStacked(true);
      return;
    }
    const timer = setTimeout(() => setStacked(false));
    onCleanup(() => clearTimeout(timer));
  });

  let opener: Element | null = null;
  createEffect(() => {
    if (props.open) opener = document.activeElement;
  });
  const focusOpener = () => {
    if (opener instanceof HTMLElement && opener.isConnected)
      opener.focus({ preventScroll: true });
  };

  const close = () => {
    stopAsking();
    props.onClose();
  };
  const askToClose = () => {
    // The bot can't carry on until its browser is handed back.
    if (props.control.held()) setLeaving(true);
    else close();
  };
  const handBackAndClose = async () => {
    if (await props.control.handBack()) close();
    // Said in the window behind, with the page that has to be left.
    else setLeaving(false);
  };
  const closeBrowser = async () => {
    if (await props.control.close()) close();
    else setClosing(false);
  };
  const askToCloseBrowser = () => {
    if (losesWork(props.control)) setClosing(true);
    else fireAndForget(closeBrowser(), 'bot-browser');
  };

  return (
    <>
      <Dialog
        open={props.open}
        fullscreen
        onOpenChange={(open) => {
          if (!open) askToClose();
        }}
        additionalContentRef={() =>
          isMobile() && (asking() || stacked()) ? document.body : undefined
        }
        onEscapeKeyDown={(event) => {
          if (!asking() && !stacked()) return;
          event.preventDefault();
          if (!props.control.pending()) stopAsking();
        }}
        onCloseAutoFocus={focusOpener}
      >
        <div class="flex size-full min-h-0 flex-col text-ink touch:pt-(--safe-top) touch:pb-(--safe-bottom)">
          <header class="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-edge-muted px-4 py-2">
            <div class="grid min-w-0 flex-1 basis-40">
              <Dialog.Title class="truncate text-base font-semibold text-ink">
                {props.control.words.title(props.botName)}
              </Dialog.Title>
              <Show when={site()}>
                {(host) => (
                  <p class="ph-no-capture truncate text-sm text-ink-muted">
                    {t('botBrowser.site', { site: host() })}
                  </p>
                )}
              </Show>
            </div>
            <HolderBadge control={props.control} botName={props.botName} />
            <div class="flex min-w-0 flex-wrap items-center justify-end gap-2">
              <Show when={props.control.session()}>
                <CancelRequestButton control={props.control} />
                <ControlButton control={props.control} />
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={props.control.pending()}
                  onClick={askToCloseBrowser}
                >
                  {props.control.words.closeMachine()}
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={t('botBrowser.reload')}
                  tooltip={t('botBrowser.reload')}
                  onClick={() => setRound((current) => current + 1)}
                >
                  <ReloadIcon class="size-4" />
                </Button>
              </Show>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={t('botBrowser.close')}
                onClick={askToClose}
              >
                <CloseIcon class="size-4" />
              </Button>
            </div>
          </header>
          <div class="hidden shrink-0 gap-1 px-4 py-2 has-[p]:grid">
            <RequestText control={props.control} />
            <ControlProblemLine control={props.control} />
          </div>
          <BrowserScreen
            class="min-h-0 flex-1"
            source={props.source}
            control={props.control}
            botName={props.botName}
            interactive
            round={round()}
            onTouch={() => setOffering(true)}
          />
        </div>
      </Dialog>
      <TakeQuestion
        open={props.open && offering()}
        onOpenChange={setOffering}
        control={props.control}
        botName={props.botName}
      />
      <ConfirmDialog
        open={props.open && leaving()}
        onOpenChange={setLeaving}
        title={props.control.words.leaveQuestion()}
        body={props.control.words.leaveDescription()}
        confirmLabel={t('botBrowser.handBack')}
        cancelLabel={t('botBrowser.keepControl')}
        onCancel={close}
        pending={props.control.pending()}
        onConfirm={() => fireAndForget(handBackAndClose(), 'bot-browser')}
      />
      <CloseQuestion
        open={props.open && closing()}
        onOpenChange={setClosing}
        control={props.control}
        botName={props.botName}
        onConfirm={() => fireAndForget(closeBrowser(), 'bot-browser')}
      />
    </>
  );
}
