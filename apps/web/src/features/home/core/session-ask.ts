import type {
  AgentRequestId,
  FoldedMessage,
  PermissionOption,
  PermissionOptionKind,
} from '@service-agent-fold/generated/types';
import { match, P } from 'ts-pattern';

type Part = FoldedMessage['parts'][number];
type ToolUse = Extract<Part, { kind: 'tool_use' }>;
type Permission = Extract<Part, { kind: 'permission' }>;
type HeldCall = Extract<Part, { kind: 'tool_approval' }>;

/** What the agent wants to do, for the sentence above the request. */
export type AskedAction =
  | { kind: 'command' | 'read' | 'delete' }
  | { kind: 'tool'; name: string; server?: string }
  | {
      kind: 'held';
      server: { slug: string; name: string };
      tool: string;
      requestedBy: string | null;
    };

/** Where the answer goes. */
type AskTarget =
  | {
      kind: 'permission';
      requestId: AgentRequestId;
      allow: string;
      deny: string;
    }
  | { kind: 'tool_approval'; approvalId: string; approver?: string };

/** A request for permission that can be shown in full beside its answers. */
export type SessionAsk = {
  /**
   * Everything the person saw and where the answer goes. An agent counts its
   * requests from zero again after a restart, so an id alone names no request.
   */
  key: string;
  action: AskedAction;
  /** The command, the paths or the arguments, whole. Empty for none. */
  text: string;
  target: AskTarget;
};

/** More than this is read in the session, never cut beside an Allow button. */
const MAX_TEXT_LENGTH = 600;
const MAX_TEXT_LINES = 12;
/** Characters that make text read otherwise than it runs. */
const HIDDEN =
  /[\p{Cc}\p{Zl}\p{Zp}\u00ad\u061c\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/u;
/** A hold on the agent's own permissions lists methods and has its own card. */
const PERMISSION_HOLD = 'macro-sdk';

function shownWhole(text: string): boolean {
  return (
    text.length <= MAX_TEXT_LENGTH &&
    text.split('\n').length <= MAX_TEXT_LINES &&
    !HIDDEN.test(text.replace(/[\n\t]/g, ''))
  );
}

/** Arguments as the person reads them; undefined when they are not known. */
function argumentsText(value: unknown): string | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  if (Object.keys(value).length === 0) return '';
  return JSON.stringify(value, null, 2);
}

type Request = Pick<SessionAsk, 'action'> & { text: string | undefined };

/** What a call would do; undefined when the history does not say all of it. */
function requestOf(tool: ToolUse): Request | undefined {
  const paths = (kind: 'read' | 'delete', list: readonly string[]) => ({
    action: { kind },
    text: list.join('\n') || undefined,
  });
  return match(tool.detail)
    .with({ kind: 'terminal' }, ({ command }) => ({
      action: { kind: 'command' as const },
      text: command?.trim() ? command : undefined,
    }))
    .with({ kind: 'read' }, (detail) => paths('read', detail.paths))
    .with({ kind: 'delete' }, (detail) => paths('delete', detail.paths))
    .with({ kind: P.union('other', 'macro') }, ({ input }) => ({
      action: {
        kind: 'tool' as const,
        ...(tool.name.kind === 'mcp'
          ? { name: tool.name.tool, server: tool.name.server }
          : { name: tool.name.name }),
      },
      text: argumentsText(input),
    }))
    .otherwise(() => undefined);
}

/** The one option of a kind; two of a kind differ in what they grant. */
function only(
  options: readonly PermissionOption[],
  kind: PermissionOptionKind
): string | undefined {
  const found = options.filter((option) => option.kind === kind);
  return found.length === 1 ? found[0]?.id : undefined;
}

function permissionAsk(part: Permission, parts: readonly Part[]) {
  const tool = parts.find(
    (other): other is ToolUse =>
      other.kind === 'tool_use' && other.id === part.toolCall
  );
  const request = tool && requestOf(tool);
  const allow = only(part.options, 'allow_once');
  const deny = only(part.options, 'reject_once');
  if (!request || !allow || !deny) return undefined;
  const target: AskTarget = {
    kind: 'permission',
    requestId: part.requestId,
    allow,
    deny,
  };
  return { ...request, target };
}

function heldAsk(part: HeldCall) {
  if (part.serverSlug === PERMISSION_HOLD) return undefined;
  const action: AskedAction = {
    kind: 'held',
    server: { slug: part.serverSlug, name: part.serverName },
    tool: part.toolName,
    requestedBy: part.requestedBy,
  };
  const target: AskTarget = {
    kind: 'tool_approval',
    approvalId: part.approvalId,
    approver: part.approver ?? undefined,
  };
  return { action, text: argumentsText(part.arguments), target };
}

/**
 * The first request in a message that waits for a yes or a no and fits here
 * whole. Undefined leaves the answer to the session.
 */
export function sessionAsk(message: FoldedMessage): SessionAsk | undefined {
  for (const part of message.parts) {
    const ask = match(part)
      .with({ kind: 'permission', outcome: { kind: 'pending' } }, (pending) =>
        permissionAsk(pending, message.parts)
      )
      .with({ kind: 'tool_approval', status: 'pending' }, heldAsk)
      .otherwise(() => undefined);
    if (ask?.text === undefined || !shownWhole(ask.text)) continue;
    const shown = { action: ask.action, text: ask.text, target: ask.target };
    return { ...shown, key: JSON.stringify([message.key, shown]) };
  }
  return undefined;
}
