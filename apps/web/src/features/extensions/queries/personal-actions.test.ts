import { ok } from 'neverthrow';
import { describe, expect, it, vi } from 'vitest';
import { personalRecipeProblem } from '../core/personal-actions';
import { type PersonalAction, personalActionClient } from './personal-actions';

const row: PersonalAction = {
  action_id: '00000000-0000-0000-0000-000000000001',
  name: 'Select ID',
  recipe: '{"version":"v1"}',
  version: 2,
  activation_epoch: 3,
  digest: 'a'.repeat(64),
  activated_at: null,
  expires_at: '2027-01-28T00:00:00Z',
};

describe('personal recipe draft validation', () => {
  it('applies the byte limit to the original UTF-8 JSON, including whitespace', () => {
    const recipe = JSON.stringify({
      version: 'v1',
      fields: [{ name: 'id', value: { op: 'copy', path: ['номер'] } }],
    });
    const atLimit =
      recipe + ' '.repeat(8192 - new TextEncoder().encode(recipe).length);
    expect(personalRecipeProblem(atLimit)).toBeUndefined();
    expect(personalRecipeProblem(atLimit + ' ')).toBe('size');
  });

  it('distinguishes malformed JSON from unsupported recipe structures', () => {
    expect(personalRecipeProblem('{')).toBe('syntax');
    expect(personalRecipeProblem('null')).toBe('schema');
    expect(personalRecipeProblem('{"version":"v2","fields":[{}]}')).toBe(
      'schema'
    );
    expect(personalRecipeProblem('{"version":"v1","fields":[]}')).toBe(
      'schema'
    );
    const fields = Array.from({ length: 17 }, (_, index) => ({
      name: String(index),
      value: { op: 'copy', path: [index] },
    }));
    expect(
      personalRecipeProblem(JSON.stringify({ version: 'v1', fields }))
    ).toBe('schema');
  });
});

describe('personal recipe management transport', () => {
  it('creates inactive content, and activation only uses the reviewed server identity', async () => {
    const send = vi.fn(async () => ok(row));
    const api = personalActionClient(send);
    await api.create('profile', { name: row.name, recipe: row.recipe });
    expect(send).toHaveBeenLastCalledWith({
      method: 'POST',
      path: '/profiles/profile/personal-actions',
      body: { name: row.name, recipe: row.recipe },
      signal: undefined,
    });
    await api.activate('profile', row);
    expect(send).toHaveBeenLastCalledWith({
      method: 'POST',
      path: '/profiles/profile/personal-actions/00000000-0000-0000-0000-000000000001/activate',
      body: { version: 2, digest: row.digest, activation_epoch: 3 },
      signal: undefined,
    });
    await api.edit('profile', row, { name: 'Changed', recipe: row.recipe });
    expect(send).toHaveBeenLastCalledWith(
      expect.objectContaining({
        body: {
          expected: { version: 2, digest: row.digest, activation_epoch: 3 },
          content: { name: 'Changed', recipe: row.recipe },
        },
      })
    );
  });

  it.each([
    { ...row, digest: 'invalid' },
    { ...row, activation_epoch: -1 },
    { ...row, recipe: 'а'.repeat(8192) },
  ])('rejects malformed or oversized response %j', async (value) => {
    const api = personalActionClient(async () => ok([value]));
    expect((await api.list('profile')).isErr()).toBe(true);
  });
});
