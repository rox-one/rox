import { describe, expect, it } from 'vitest';
import {
  knownRepositorySelection,
  mergeConnectedRepositories,
  visibleRepositories,
} from './connected-repositories';

describe('mergeConnectedRepositories', () => {
  it('keeps repositories without pull requests and joins the same one by name', () => {
    expect(
      mergeConnectedRepositories(
        ['Acme/Web', 'acme/empty'],
        [
          { id: '7', label: 'acme/web' },
          { id: '9', label: 'other/api' },
        ]
      )
    ).toEqual([
      { id: 'acme/empty', owner: 'acme', name: 'empty', repositoryIds: [] },
      { id: 'acme/web', owner: 'Acme', name: 'Web', repositoryIds: ['7'] },
      { id: 'other/api', owner: 'other', name: 'api', repositoryIds: ['9'] },
    ]);
  });

  it('leaves out names that are not owner/name', () => {
    expect(mergeConnectedRepositories(['web', 'a/b/c', '/x'], [])).toEqual([]);
  });
});

describe('knownRepositorySelection', () => {
  const repositories = mergeConnectedRepositories(['acme/web'], []);

  it('forgets a removed repository once the list is complete', () => {
    expect(
      knownRepositorySelection(['acme/web', 'acme/gone'], repositories, true)
    ).toEqual(['acme/web']);
  });

  it('keeps the choice while the list is incomplete', () => {
    expect(
      knownRepositorySelection(['acme/gone'], repositories, false)
    ).toEqual(['acme/gone']);
  });
});

describe('visibleRepositories', () => {
  const repositories = mergeConnectedRepositories(
    Array.from({ length: 12 }, (_, index) => `acme/r${10 + index}`),
    []
  );

  it('shortens a long list but keeps the chosen repository', () => {
    const shown = visibleRepositories(repositories, ['acme/r21'], false);
    expect(shown).toHaveLength(9);
    expect(shown.at(-1)?.id).toBe('acme/r21');
  });

  it('shows all of a short or opened list', () => {
    expect(visibleRepositories(repositories, [], true)).toHaveLength(12);
    expect(
      visibleRepositories(repositories.slice(0, 9), [], false)
    ).toHaveLength(9);
  });
});
