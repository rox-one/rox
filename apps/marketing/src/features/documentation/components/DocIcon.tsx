import At from '@icon/system/regular/at.svg';
import Bell from '@icon/system/regular/bell.svg';
import Blueprint from '@icon/system/regular/blueprint.svg';
import BracketsCurly from '@icon/system/regular/brackets-curly.svg';
import Brain from '@icon/system/regular/brain.svg';
import Buildings from '@icon/system/regular/buildings.svg';
import CalendarBlank from '@icon/system/regular/calendar-blank.svg';
import CalendarCheck from '@icon/system/regular/calendar-check.svg';
import ChatsCircle from '@icon/system/regular/chats-circle.svg';
import ClipboardText from '@icon/system/regular/clipboard-text.svg';
import ClockClockwise from '@icon/system/regular/clock-clockwise.svg';
import Code from '@icon/system/regular/code.svg';
import Cube from '@icon/system/regular/cube.svg';
import Database from '@icon/system/regular/database.svg';
import Envelope from '@icon/system/regular/envelope.svg';
import FileText from '@icon/system/regular/file-text.svg';
import FolderSimple from '@icon/system/regular/folder-simple.svg';
import Gear from '@icon/system/regular/gear.svg';
import GitBranch from '@icon/system/regular/git-branch.svg';
import GitPullRequest from '@icon/system/regular/git-pull-request.svg';
import Globe from '@icon/system/regular/globe.svg';
import House from '@icon/system/regular/house.svg';
import Lightning from '@icon/system/regular/lightning.svg';
import ListChecks from '@icon/system/regular/list-checks.svg';
import Lock from '@icon/system/regular/lock.svg';
import MagnifyingGlass from '@icon/system/regular/magnifying-glass.svg';
import Newspaper from '@icon/system/regular/newspaper.svg';
import PhoneCall from '@icon/system/regular/phone-call.svg';
import PlugsConnected from '@icon/system/regular/plugs-connected.svg';
import Pulse from '@icon/system/regular/pulse.svg';
import PuzzlePiece from '@icon/system/regular/puzzle-piece.svg';
import Question from '@icon/system/regular/question.svg';
import Rocket from '@icon/system/regular/rocket.svg';
import Shapes from '@icon/system/regular/shapes.svg';
import ShareNetwork from '@icon/system/regular/share-network.svg';
import ShieldCheck from '@icon/system/regular/shield-check.svg';
import SidebarSimple from '@icon/system/regular/sidebar-simple.svg';
import Properties from '@icon/system/regular/sliders-horizontal.svg';
import Sparkle from '@icon/system/regular/sparkle.svg';
import Stack from '@icon/system/regular/stack.svg';
import Table from '@icon/system/regular/table.svg';
import Tag from '@icon/system/regular/tag.svg';
import TerminalWindow from '@icon/system/regular/terminal-window.svg';
import User from '@icon/system/regular/user.svg';
import Users from '@icon/system/regular/users.svg';
import UsersThree from '@icon/system/regular/users-three.svg';
import Books from '@phosphor/books.svg';
import type { Component, JSX } from 'solid-js';
import { Dynamic } from 'solid-js/web';

/** The `icon` of a guide, drawn the way the app draws the same section. */
export const DOC_ICONS: Record<
  string,
  Component<JSX.SvgSVGAttributes<SVGSVGElement>>
> = {
  'arrow-right-arrow-left': Rocket,
  at: At,
  bell: Bell,
  bolt: Lightning,
  books: Books,
  'brackets-curly': BracketsCurly,
  brain: Brain,
  buildings: Buildings,
  calendar: CalendarBlank,
  'calendar-check': CalendarCheck,
  'clipboard-list': ClipboardText,
  clock: ClockClockwise,
  code: Code,
  'code-pull-request': GitPullRequest,
  comment: ChatsCircle,
  cube: Cube,
  database: Database,
  envelope: Envelope,
  file: FileText,
  folder: FolderSimple,
  gear: Gear,
  github: GitBranch,
  globe: Globe,
  headset: Question,
  house: House,
  'layer-group': Stack,
  lock: Lock,
  'magnifying-glass': MagnifyingGlass,
  newspaper: Newspaper,
  'pen-ruler': Blueprint,
  'phone-volume': PhoneCall,
  plug: PlugsConnected,
  pulse: Pulse,
  'puzzle-piece': PuzzlePiece,
  shapes: Shapes,
  share: ShareNetwork,
  'shield-check': ShieldCheck,
  sidebar: SidebarSimple,
  sparkle: Sparkle,
  'square-check': ListChecks,
  table: Table,
  tag: Tag,
  tags: Tag,
  terminal: TerminalWindow,
  user: User,
  users: Users,
  'users-three': UsersThree,
  list: Properties,
};

/** Always decorative: the name of the guide stands beside it. */
export function DocIcon(props: { name: string; size?: number }) {
  return (
    <Dynamic
      component={DOC_ICONS[props.name] ?? FileText}
      class="docs-icon"
      width={props.size ?? 16}
      height={props.size ?? 16}
      aria-hidden="true"
    />
  );
}
