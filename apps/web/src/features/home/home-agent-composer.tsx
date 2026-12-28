import { startPendingSession } from '@app/features/block-agent/context/pending-session';
import { useSplitPanelOrThrow } from '@components/app/split-layout/layoutUtils';
import { useSettingsState } from '@core/constant/SettingsState';
import { useUserId } from '@core/context/user';
import { useWarmAgentSessionQuery } from '@queries/agent-session/warm';
import '../agents-view/agents-view.css';
import {
  createPersistedComposerDraft,
  HOME_CONVERSATION_ATTACHMENTS_KEY,
  HOME_CONVERSATION_DRAFT_KEY,
} from '../agents-view/primitives/composer-draft';
import { createAgentRosterSource } from '../agents-view/queries/agent-roster-source';
import {
  NewChatPage,
  type StartConversation,
} from '../agents-view/views/NewChatPage';
import { registerHomeComposerEnter } from './home-composer-enter';
import { useHomeView } from './home-view-context';

/**
 * Home supplies its saved draft and attachments to the same composer used by
 * Agents, and decides where a started session opens.
 */
export function HomeComposer(props: {
  autoFocus?: boolean;
  /** Without the greeting, for a composer inside a widget. */
  compact?: boolean;
  sendLabel?: string;
  placeholder?: string;
  onStarted: (sessionId: string) => void;
}) {
  const panel = useSplitPanelOrThrow();
  const roster = createAgentRosterSource();
  const settings = useSettingsState();
  const userId = useUserId();
  useWarmAgentSessionQuery(userId);
  const { draft, setDraft } = createPersistedComposerDraft(
    HOME_CONVERSATION_DRAFT_KEY,
    userId
  );
  let focus: (() => void) | undefined;
  registerHomeComposerEnter(panel.splitHotkeyScope, () => focus?.());
  // The server lists the session's row as the viewer's work before the sandbox boots.
  const start = (conversation: StartConversation) => {
    const id = startPendingSession({
      ...conversation,
      userId: userId(),
      submitSurface: 'home',
    });
    props.onStarted(id);
  };
  return (
    <div class="agents-view-portal agents-scope min-w-0 [&_.newchat]:p-0">
      <NewChatPage
        roster={roster.roster()}
        rosterLoading={roster.loading()}
        availabilityLoading={roster.availabilityLoading()}
        draft={draft()}
        attachmentsKey={HOME_CONVERSATION_ATTACHMENTS_KEY}
        onDraftChange={setDraft}
        compact={props.compact}
        inFlow={props.compact}
        sendLabel={props.sendLabel}
        placeholder={props.placeholder}
        autoFocus={props.autoFocus}
        registerFocus={(callback) => {
          focus = callback;
        }}
        onStart={start}
        onOpenRoster={() => settings.openSettings('Agents')}
      />
    </div>
  );
}

/** Desktop Home's composer: a session opens in its detail pane, not Agents. */
export function HomeAgentComposer(props: { autoFocus?: boolean }) {
  const home = useHomeView();
  return (
    <HomeComposer
      autoFocus={props.autoFocus}
      onStarted={home.openStartedSession}
    />
  );
}
