import { t } from '@app/lib/i18n';
import { useQueryAccount } from '@queries/auth/use-query-account';
import { Button } from '@ui';
import { For, Show } from 'solid-js';
import { BOT_PROFILE_TABS, type BotProfileTab } from '../core/route';
import { useOpenBotProfile } from '../open-bot-profile';
import { useOwnPersonalBot } from '../queries/bot';
import { useBrowserSource } from '../queries/browser';
import { useComputerSource } from '../queries/computer';
import { BrowserStatus } from './browser-status';

/** What the conversation knows that the browser doesn't. */
type Place = {
  /** Whether the bot is at work. */
  botWorks?: boolean;
  /** Where its screen goes beside the chat, while there is room for it. */
  beside?: HTMLElement;
};

/** The bot's browser, and its computer under it. */
function Machines(props: Place & { botId: string; botName: string }) {
  const source = useBrowserSource(
    () => props.botId,
    () => props.botWorks ?? false
  );
  const computer = useComputerSource(
    () => props.botId,
    () => props.botWorks ?? false
  );
  return (
    <For each={[source, computer]}>
      {(machine) => (
        <BrowserStatus
          source={machine}
          botName={props.botName}
          withRequests
          beside={props.beside}
        />
      )}
    </For>
  );
}

/** The browser and the computer of one of the viewer's own bots, in its conversation. */
export function ChatBrowser(
  props: Place & { botId: string; botName?: string }
) {
  return (
    <div class="grid max-h-[calc(var(--dvh,1dvh)*60)] min-w-0 gap-2 overflow-y-auto empty:hidden">
      {/* Keyed: another bot starts with no request of the last one. */}
      <Show when={props.botId} keyed>
        {(botId) => (
          <Machines
            botId={botId}
            botName={props.botName ?? t('botBrowser.theBot')}
            botWorks={props.botWorks}
            beside={props.beside}
          />
        )}
      </Show>
    </div>
  );
}

// Keep the chat independent of the profile's six view modules.
const SECTIONS: Record<BotProfileTab, () => string> = {
  activity: () => t('botProfile.tabActivity'),
  schedule: () => t('botSchedule.tab'),
  memory: () => t('botProfile.tabMemory'),
  connections: () => t('botBrowser.connections'),
  spend: () => t('botSpend.tab'),
  settings: () => t('botProfile.tabSettings'),
};

function BotShortcuts(props: { botId: string }) {
  const open = useOpenBotProfile();
  return (
    <nav
      aria-label={t('botProfile.tabs')}
      class="scrollbar-hidden flex min-w-0 gap-1 overflow-x-auto overscroll-x-contain py-1"
    >
      <For each={BOT_PROFILE_TABS}>
        {(tab) => (
          <Button
            size="sm"
            variant="ghost"
            class="shrink-0 whitespace-nowrap"
            onClick={() => open(props.botId, tab)}
          >
            {SECTIONS[tab]()}
          </Button>
        )}
      </For>
    </nav>
  );
}

/** The same in a bot's direct chat. Nothing for a bot of somebody else's. */
export function ChannelBrowser(props: Place & { botId: string | undefined }) {
  const account = useQueryAccount();
  const bot = useOwnPersonalBot(() => (account() ? props.botId : undefined));

  return (
    <Show when={bot()}>
      {(own) => (
        <div class="pointer-events-auto flex shrink-0 flex-col items-center px-4 has-[section]:py-3">
          <div class="macro-message-width">
            <BotShortcuts botId={own().id} />
            <ChatBrowser
              botId={own().id}
              botName={own().name}
              botWorks={props.botWorks}
              beside={props.beside}
            />
          </div>
        </div>
      )}
    </Show>
  );
}
