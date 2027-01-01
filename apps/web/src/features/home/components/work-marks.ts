import type {
  WorkConnectionId,
  WorkItem,
} from '@app/features/work-connections/core/work';
import OpenAiIcon from '@core/component/AI/assets/openai.svg';
import ClaudeIcon from '@icon/claude-color.svg';
import GithubIcon from '@icon/mcp-github.svg';
import GitBranchIcon from '@icon/system/regular/git-branch.svg';
import RobotIcon from '@icon/system/regular/robot.svg';
import CursorIcon from '@icon/wide-cursor-ide.svg';
import type { Component, JSX } from 'solid-js';

export type WorkMark = Component<JSX.SvgSVGAttributes<SVGSVGElement>>;

/** The mark of each place work comes from. GitLab's own comes with its link. */
export const CONNECTION_MARK: Record<WorkConnectionId, WorkMark> = {
  'claude-code': ClaudeIcon,
  codex: OpenAiIcon,
  cursor: CursorIcon,
  'other-agents': RobotIcon,
  github: GithubIcon,
  gitlab: GitBranchIcon,
};

/** Product names, the same in every language; `other-agents` has none. */
export const CONNECTION_NAME: Partial<Record<WorkConnectionId, string>> = {
  'claude-code': 'Claude Code',
  codex: 'Codex',
  cursor: 'Cursor',
  github: 'GitHub',
  gitlab: 'GitLab',
};

export const markOf = ({ connectionId }: WorkItem): WorkMark =>
  connectionId ? CONNECTION_MARK[connectionId] : RobotIcon;
