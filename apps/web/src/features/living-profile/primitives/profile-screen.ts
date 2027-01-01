import type { Accessor } from 'solid-js';
import type {
  Explanation,
  ProfileFactDetail,
  ProfileFacts,
  ProfileOverview,
  ProfileTopic,
} from '../core/profile';
import {
  type ProfilePlace,
  type ProfileSource,
  profilePath,
  profilePlace,
} from '../core/route';

/** Something read from the server. What was read stays through an error. */
export type Reading<Data> = {
  /** Undefined until it is read. */
  data: Accessor<Data | undefined>;
  failed: Accessor<boolean>;
  retry: () => void;
};

/** A change being saved, and what it is about. */
export type Change<Input> = {
  run: (input: Input, options?: { onSuccess: () => void }) => void;
  pending: Accessor<Input | undefined>;
};

export type ProfileChangeSet = {
  save: Change<{ sources: readonly ProfileSource[] }>;
  stop: Change<object>;
  tell: Change<{ topic: ProfileTopic; text: string; key: string }>;
  confirm: Change<{ id: string; text?: string }>;
  forget: Change<{ id: string }>;
  erase: Change<{ id: string }>;
  topic: Change<{ topic: ProfileTopic; closed: boolean }>;
  explain: Change<{ id: string; explanation: Explanation }>;
};

export type ProfileLocation = {
  section: Accessor<string | undefined>;
  item: Accessor<string | undefined>;
  go: (path: string) => void;
};

export type ProfileReadings = {
  /** `null` while the person has not switched the profile on. */
  overview: Reading<ProfileOverview | null>;
  facts: Reading<ProfileFacts>;
  /** The fact the address names; `null` when there is none. */
  fact: Reading<ProfileFactDetail | null>;
};

/** What the desktop and the touch view draw and do. */
export function createProfileScreen(
  location: ProfileLocation,
  readings: ProfileReadings,
  changes: ProfileChangeSet
) {
  return {
    ...readings,
    changes,
    now: () => new Date(),
    /** Undefined when the address names no screen. */
    place: () => profilePlace(location.section(), location.item()),
    open: (place: ProfilePlace) => location.go(profilePath(place)),
    setSource: (source: ProfileSource, on: boolean) => {
      const profile = readings.overview.data();
      if (!profile) return;
      const others = profile.settings.sources.filter((own) => own !== source);
      changes.save.run({ sources: on ? [...others, source] : others });
    },
    /** Whether an answer about this fact or prediction is being saved. */
    isSaving: (id: string) =>
      [changes.confirm, changes.forget, changes.erase, changes.explain].some(
        (change) => change.pending()?.id === id
      ),
  };
}

export type ProfileScreen = ReturnType<typeof createProfileScreen>;
