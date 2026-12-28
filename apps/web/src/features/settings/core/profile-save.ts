import type { MachineDef } from '@rox-one/machine';

/** Where saving the profile stands. `saved` is a note that goes by itself. */
export type ProfileSave =
  | { t: 'idle' }
  | { t: 'saving' }
  | { t: 'saved' }
  | { t: 'failed' };

export type ProfileSaveEvent =
  | { t: 'started' }
  | { t: 'succeeded' }
  | { t: 'failed' }
  | { t: 'edited' }
  /** The saved note was up long enough. */
  | { t: 'note-ended' }
  /** The draft was dropped, or another account came into view. */
  | { t: 'reset' };

/** How long the saved note stays, in ms. */
export const SAVED_NOTE_MS = 3000;

const settled = (_state: ProfileSave, event: ProfileSaveEvent) => {
  if (event.t === 'started') return { state: { t: 'saving' as const } };
  if (event.t === 'edited' || event.t === 'reset') {
    return { state: { t: 'idle' as const } };
  }
  return undefined;
};

/**
 * Editing while a save is on its way does not end that save: the new text is a
 * draft of its own. The `saved` scope owns the timer that sends `note-ended`.
 */
export const profileSave: MachineDef<ProfileSave, ProfileSaveEvent> = {
  idle: { on: settled },
  saving: {
    on: (_state, event) => {
      if (event.t === 'succeeded') return { state: { t: 'saved' } };
      if (event.t === 'failed') return { state: { t: 'failed' } };
      if (event.t === 'reset') return { state: { t: 'idle' } };
      return undefined;
    },
  },
  saved: {
    on: (state, event) =>
      event.t === 'note-ended'
        ? { state: { t: 'idle' } }
        : settled(state, event),
  },
  failed: { on: settled },
};
