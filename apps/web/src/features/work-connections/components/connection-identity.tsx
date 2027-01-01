import { t } from '@app/lib/i18n';
import OpenAiIcon from '@core/component/AI/assets/openai.svg';
import ClaudeIcon from '@icon/claude-color.svg';
import GitlabIcon from '@icon/gitlab-color.svg';
import GithubIcon from '@icon/mcp-github.svg';
import TerminalIcon from '@icon/system/regular/terminal-window.svg';
import CursorIcon from '@icon/wide-cursor-ide.svg';
import type { JSX } from 'solid-js';
import { match } from 'ts-pattern';
import type { WorkConnectionId } from '../core/work';

/** Product names stay as their makers write them. */
export const connectionName = (id: WorkConnectionId): string =>
  match(id)
    .with('claude-code', () => 'Claude Code')
    .with('codex', () => 'Codex')
    .with('cursor', () => 'Cursor')
    .with('other-agents', () => t('workConnections.otherAgents'))
    .with('github', () => 'GitHub')
    .with('gitlab', () => 'GitLab')
    .exhaustive();

/** What the person gets from it, in one line. */
export const connectionPurpose = (id: WorkConnectionId): string =>
  match(id)
    .with('claude-code', () => t('workConnections.purposeClaudeCode'))
    .with('codex', () => t('workConnections.purposeCodex'))
    .with('cursor', () => t('workConnections.purposeCursor'))
    .with('other-agents', () => t('workConnections.purposeOtherAgents'))
    .with('github', () => t('workConnections.purposeGithub'))
    .with('gitlab', () => t('workConnections.purposeGitlab'))
    .exhaustive();

export const connectionIcon = (id: WorkConnectionId): JSX.Element =>
  match(id)
    .with('claude-code', () => <ClaudeIcon />)
    .with('codex', () => <OpenAiIcon />)
    .with('cursor', () => <CursorIcon />)
    .with('other-agents', () => <TerminalIcon />)
    .with('github', () => <GithubIcon />)
    .with('gitlab', () => <GitlabIcon />)
    .exhaustive();
