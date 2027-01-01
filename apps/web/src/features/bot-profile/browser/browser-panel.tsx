import { t } from '@app/lib/i18n';
import ExpandIcon from '@icon/system/regular/arrows-out-simple.svg';
import CloseIcon from '@icon/system/regular/x.svg';
import { Button } from '@ui';
import { createSignal, createUniqueId, Show } from 'solid-js';
import type { BrowserSource } from '../context/bot-profile-context';
import type { BrowserControl } from './browser-control';
import {
  CancelRequestButton,
  ControlButton,
  ControlProblemLine,
  HolderBadge,
  RequestText,
  StopButton,
  TakeQuestion,
} from './browser-dialog';
import { BrowserScreen } from './browser-screen';

/** A bot's browser or computer beside its chat: what it does, and everything its owner can
 *  do about it without leaving the conversation. */
export function BrowserPanel(props: {
  source: BrowserSource;
  control: BrowserControl;
  botName: string;
  /** The full-size view shows the screen, so the panel doesn't. */
  covered: boolean;
  onExpand(): void;
  onHide(): void;
}) {
  const titleId = createUniqueId();
  const [offering, setOffering] = createSignal(false);

  return (
    <section
      aria-labelledby={titleId}
      class="flex size-full min-h-0 min-w-0 flex-col border-l border-edge-muted bg-surface text-ink"
    >
      <header class="flex shrink-0 items-center gap-2 border-b border-edge-muted py-2 pr-2 pl-3">
        <div class="grid min-w-0 flex-1">
          <h2 id={titleId} class="truncate text-sm font-medium">
            {props.control.words.title(props.botName)}
          </h2>
          <Show when={props.control.session()?.host}>
            {(host) => (
              <p class="ph-no-capture truncate text-xs text-ink-muted">
                {host()}
              </p>
            )}
          </Show>
        </div>
        <HolderBadge control={props.control} botName={props.botName} />
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={t('botBrowser.expand')}
          tooltip={t('botBrowser.expand')}
          onClick={() => props.onExpand()}
        >
          <ExpandIcon class="size-4" />
        </Button>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={t('botBrowser.hideScreen')}
          tooltip={t('botBrowser.hideScreen')}
          onClick={() => props.onHide()}
        >
          <CloseIcon class="size-4" />
        </Button>
      </header>
      <div class="relative min-h-0 flex-1">
        <Show when={!props.covered}>
          <BrowserScreen
            class="size-full"
            source={props.source}
            control={props.control}
            botName={props.botName}
            interactive
            // It came by itself, so it doesn't count as watched until the
            // owner has control.
            glance={!props.control.held()}
            onWatch={props.onExpand}
            onTouch={() => setOffering(true)}
          />
        </Show>
      </div>
      <footer class="grid shrink-0 gap-2 border-t border-edge-muted px-3 py-2">
        <RequestText control={props.control} />
        <ControlProblemLine control={props.control} />
        <div class="flex flex-wrap items-center gap-2">
          <ControlButton control={props.control} />
          <CancelRequestButton control={props.control} />
          <StopButton control={props.control} botName={props.botName} />
        </div>
      </footer>
      <TakeQuestion
        open={offering()}
        onOpenChange={setOffering}
        control={props.control}
        botName={props.botName}
      />
    </section>
  );
}
