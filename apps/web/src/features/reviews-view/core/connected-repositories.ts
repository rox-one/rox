/** A GitHub repository Rox can show pull requests and issues of. */
export type ConnectedRepository = {
  /** `owner/name` in lower case: GitHub names ignore case. */
  id: string;
  owner: string;
  name: string;
  /**
   * The numeric GitHub ids its stored pull requests carry; empty while none
   * are stored.
   */
  repositoryIds: string[];
};

/**
 * One list out of the repositories the GitHub App reaches and those pull
 * requests are stored for: either can hold one the other lacks. Names are
 * `owner/name`; anything else is left out.
 */
export function mergeConnectedRepositories(
  reachable: readonly string[],
  withPullRequests: readonly { id: string; label: string }[]
): ConnectedRepository[] {
  const merged = new Map<string, ConnectedRepository>();
  const add = (label: string, repositoryId?: string) => {
    const [owner, name, ...rest] = label.split('/');
    if (!owner || !name || rest.length > 0) return;
    const id = label.toLowerCase();
    const repository = merged.get(id) ?? { id, owner, name, repositoryIds: [] };
    if (repositoryId) repository.repositoryIds.push(repositoryId);
    merged.set(id, repository);
  };
  for (const label of reachable) add(label);
  for (const { id, label } of withPullRequests) add(label, id);
  return [...merged.values()].sort((a, b) => a.id.localeCompare(b.id));
}

export const repositoryFullName = (repository: ConnectedRepository) =>
  `${repository.owner}/${repository.name}`;

/**
 * The chosen repositories that still exist. A name leaves the choice only
 * once the whole list is known, so a failed read never widens the view.
 */
export function knownRepositorySelection(
  chosen: readonly string[],
  repositories: readonly ConnectedRepository[],
  complete: boolean
): string[] {
  if (!complete) return [...chosen];
  const known = new Set(repositories.map((repository) => repository.id));
  return chosen.filter((id) => known.has(id));
}

/** Rows a long repository list starts with. */
const COLLAPSED_REPOSITORIES = 8;

/** The rows to show while the list is not opened in full: chosen ones stay. */
export function visibleRepositories(
  repositories: readonly ConnectedRepository[],
  chosen: readonly string[],
  expanded: boolean
): ConnectedRepository[] {
  // One hidden row would take the place of the button that shows it.
  if (expanded || repositories.length <= COLLAPSED_REPOSITORIES + 1)
    return [...repositories];
  return repositories.filter(
    (repository, index) =>
      index < COLLAPSED_REPOSITORIES || chosen.includes(repository.id)
  );
}
