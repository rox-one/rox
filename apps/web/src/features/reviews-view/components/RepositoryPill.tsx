import { rowPillClasses } from '@entity/components/row-pill';
import GitBranchIcon from '@icon/system/regular/git-branch.svg';

/**
 * The repository a row belongs to. Its text stays when a crowded row reduces
 * the other pills to icons, so rows of several repositories can be told apart.
 */
export function RepositoryPill(props: { owner: string; repo: string }) {
  return (
    <span
      title={`${props.owner}/${props.repo}`}
      class={rowPillClasses('max-w-40 shrink-0')}
    >
      <GitBranchIcon class="size-3 shrink-0" />
      <span class="min-w-0 truncate">{props.repo}</span>
    </span>
  );
}
