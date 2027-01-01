import { conversationState } from '@app/features/agents-view/core/conversation-state';
import { isMercuryLive } from '@app/features/theme/signals/themeSignals';
import { t } from '@app/lib/i18n';
import type { EntityData } from '@entity';
import { match } from 'ts-pattern';
import { byUrgency } from './core/session-standing';
import { useHomeNavigation } from './home-navigation';
import { wayTo } from './primitives/list-rows';
import { HOME_SESSIONS_INPUT } from './queries/home-widget-inputs';
import { RecentWidget } from './recent-widget';
import { askBelow } from './session-ask';

const isSession = (entity: EntityData) =>
  entity.type === 'agent_session' || entity.type === 'chat';

function sessionBadge(entity: EntityData): string | undefined {
  if (entity.type !== 'agent_session') return undefined;
  return match(conversationState(entity.status, entity.turnState))
    .with('starting', 'working', () => t('home.sessionWorking'))
    .with('waiting', () => t('home.sessionWaiting'))
    .with('dormant', () => undefined)
    .exhaustive();
}

/** The latest sessions and chats, with what a waiting one asks. */
export function RecentSessionsWidget() {
  const navigation = useHomeNavigation();
  const openAgents = () => navigation.openSection('agents');
  return (
    <RecentWidget
      id="recent-sessions"
      input={HOME_SESSIONS_INPUT}
      belongs={isSession}
      text={{
        badge: sessionBadge,
        below: askBelow,
        ledgerOrder: byUrgency,
        announces: true,
      }}
      note={isMercuryLive() ? t('home.sessionsOrder') : undefined}
      empty={t('home.sessionsEmpty')}
      emptyAction={{ label: t('home.sessionsAction'), onClick: openAgents }}
      actions={[{ label: wayTo('home.allSessions'), onClick: openAgents }]}
    />
  );
}
