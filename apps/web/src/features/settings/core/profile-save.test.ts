import { simulate } from '@rox-one/machine';
import { expect, it } from 'vitest';
import {
  type ProfileSave,
  type ProfileSaveEvent,
  profileSave,
} from './profile-save';

const after = (...events: ProfileSaveEvent['t'][]): ProfileSave['t'] =>
  simulate<ProfileSave, ProfileSaveEvent, never>(
    profileSave,
    { t: 'idle' },
    events.map((t) => ({ t }))
  ).state.t;

it('shows a save until its note ends', () => {
  expect(after('started')).toBe('saving');
  expect(after('started', 'succeeded')).toBe('saved');
  expect(after('started', 'succeeded', 'note-ended')).toBe('idle');
});

it('keeps saving while the person types on', () => {
  expect(after('started', 'edited')).toBe('saving');
  expect(after('started', 'edited', 'succeeded')).toBe('saved');
});

it('keeps a failure until the next edit or save', () => {
  expect(after('started', 'failed')).toBe('failed');
  expect(after('started', 'failed', 'note-ended')).toBe('failed');
  expect(after('started', 'failed', 'edited')).toBe('idle');
  expect(after('started', 'failed', 'started')).toBe('saving');
});

it('ignores an answer that comes after a reset', () => {
  expect(after('started', 'reset', 'succeeded')).toBe('idle');
});
