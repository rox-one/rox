import { t } from '@app/lib/i18n';
import type { TeamMemberPresence } from '@service-connection/generated/schemas/teamMemberPresence';
import { type Accessor, type JSX, mapArray } from 'solid-js';
import type { HomeListItem } from '../bento/types';

/** The rows of the people on a team. A name that arrives later replaces the
 * address shown until then. */
export function createTeamRows(options: {
  people: Accessor<readonly TeamMemberPresence[]>;
  viewerId: Accessor<string | undefined>;
  nameOf: (userId: string) => string;
  lastSeen: (at: string) => string;
  face: (person: TeamMemberPresence) => JSX.Element;
  open: (userId: string) => void;
}): Accessor<HomeListItem[]> {
  return mapArray(options.people, (person): HomeListItem => {
    const isViewer = () => person.userId === options.viewerId();
    return {
      id: person.userId,
      // A getter: names load after the list, and this function runs once.
      get label() {
        const name = options.nameOf(person.userId);
        return isViewer() ? `${name} ${t('teamMembers.you')}` : name;
      },
      lead: () => options.face(person),
      badge: person.online ? t('home.teamOnlineNow') : undefined,
      live: person.online,
      detail:
        !person.online && person.lastSeenAt
          ? options.lastSeen(person.lastSeenAt)
          : undefined,
      get onClick() {
        return isViewer() ? undefined : () => options.open(person.userId);
      },
    };
  });
}
