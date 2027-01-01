import { createRoot, createSignal } from 'solid-js';
import { describe, expect, it } from 'vitest';
import { createTeamRows } from './team-rows';

const lastSeenAt = '2027-01-10T09:00:00Z';

function rows(nameOf: (userId: string) => string) {
  return createTeamRows({
    people: () => [
      { userId: 'me', online: true },
      { userId: 'other', online: false, lastSeenAt },
    ],
    viewerId: () => 'me',
    nameOf,
    lastSeen: (at) => `seen ${at}`,
    face: () => undefined,
    open: () => {},
  });
}

describe('createTeamRows', () => {
  it('shows a name that loads after the list', () => {
    createRoot((dispose) => {
      const [names, setNames] = createSignal<Record<string, string>>({});
      const list = rows((userId) => names()[userId] ?? `${userId}@`);
      expect(list()[1]?.label).toBe('other@');
      setNames({ other: 'Second Person' });
      expect(list()[1]?.label).toBe('Second Person');
      dispose();
    });
  });

  it('marks who is online and says when the others were', () => {
    createRoot((dispose) => {
      const [me, other] = rows((userId) => userId)();
      expect(me?.live).toBe(true);
      expect(me?.detail).toBeUndefined();
      expect(me?.onClick).toBeUndefined();
      expect(other?.live).toBe(false);
      expect(other?.badge).toBeUndefined();
      expect(other?.detail).toBe(`seen ${lastSeenAt}`);
      expect(other?.onClick).toBeDefined();
      dispose();
    });
  });
});
