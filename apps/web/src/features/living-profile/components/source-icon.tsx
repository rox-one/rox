import GithubIcon from '@icon/mcp-github.svg';
import CalendarIcon from '@icon/system/regular/calendar-blank.svg';
import ChatIcon from '@icon/system/regular/chat-circle.svg';
import TaskIcon from '@icon/system/regular/check-square.svg';
import MailIcon from '@icon/system/regular/envelope-simple.svg';
import DocumentIcon from '@icon/system/regular/file-text.svg';
import AgentIcon from '@icon/system/regular/robot.svg';
import PersonIcon from '@icon/system/regular/user.svg';
import { Dynamic } from 'solid-js/web';
import type { ProfileSource } from '../core/route';

const ICONS = {
  tasks: TaskIcon,
  calendar: CalendarIcon,
  documents: DocumentIcon,
  agents: AgentIcon,
  github: GithubIcon,
  mail: MailIcon,
  chats: ChatIcon,
  person: PersonIcon,
} satisfies Record<ProfileSource, unknown>;

export function SourceIcon(props: { source: ProfileSource; class?: string }) {
  return (
    <Dynamic
      component={ICONS[props.source]}
      class={props.class ?? 'size-4 shrink-0 text-ink-muted'}
      aria-hidden="true"
    />
  );
}
