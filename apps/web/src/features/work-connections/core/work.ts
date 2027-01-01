/** What a person connects to Rox: a place their agents run, or a code host. */
export type WorkConnectionId =
  | 'claude-code'
  | 'codex'
  | 'cursor'
  | 'other-agents'
  | 'github'
  | 'gitlab';

/**
 * `unknown` is not `not_connected`: the server did not answer, or no session on
 * a paired machine has named its agent yet.
 */
export type WorkConnectionState =
  | 'connected'
  | 'offline'
  | 'attention'
  | 'not_connected'
  | 'unknown';

/** Why a connection needs the person, or why its state is unknown. */
export type WorkConnectionReason =
  | 'sign_in_expired'
  | 'machine_offline'
  | 'agent_not_reported'
  | 'token_refused'
  | 'no_answer';

export type WorkConnection = {
  id: WorkConnectionId;
  state: WorkConnectionState;
  reason?: WorkConnectionReason;
  /** The linked account, when the service names it. */
  account?: string;
  /** Repositories or machines behind it; absent when not known. */
  units?: number;
  /** When a machine last connected. Code hosts report no such time. */
  lastConnectedAt?: string;
};

/** The one order of the feed: what waits for the person comes first. */
export type WorkStanding =
  | 'waiting'
  | 'failed'
  | 'working'
  | 'todo'
  | 'finished';

/** `off`: the source is not connected, so it has nothing to load. */
export type WorkSourceStatus = 'loading' | 'ready' | 'error' | 'off';

export type WorkSource = {
  status: () => WorkSourceStatus;
  /** The server has more than the overview loads. */
  hasMore: () => boolean;
  retry: () => void;
};

export type WorkSourceId = 'agents' | 'sessions' | 'pullRequests' | 'issues';

type WorkItemBase = {
  id: string;
  title: string;
  standing: WorkStanding;
  updatedAt?: string;
};

export type WorkPullRequestState = 'open' | 'draft' | 'closed' | 'merged';

export type WorkSession = WorkItemBase & {
  kind: 'session';
  ownerId: string;
  agentId: string;
  agentName?: string;
  /** The connection it runs on; absent for Rox's own agents. */
  connectionId?: WorkConnectionId;
  /** `owner/name`. */
  repository?: string;
  /** The working branch once the runtime reports one, else the starting one. */
  branch?: string;
  startedAt?: string;
  pullRequest?: { url: string; state?: WorkPullRequestState };
};

export type WorkChecks = 'running' | 'passed' | 'failed' | 'unknown';

export type WorkReview =
  | 'approved'
  | 'changes_requested'
  | 'review_required'
  | 'unknown';

type HostedItem = WorkItemBase & {
  connectionId: 'github' | 'gitlab';
  /** `owner/name`. */
  repository: string;
  number: number;
  url: string;
};

export type WorkPullRequest = HostedItem & {
  kind: 'pull_request';
  draft: boolean;
  checks: WorkChecks;
  review: WorkReview;
  /**
   * Conflicts only. Branch protection is not read, so "no conflicts" does not
   * promise that the host accepts a merge.
   */
  conflicts: boolean | 'unknown';
  waitsForViewer: boolean;
};

export type WorkIssue = HostedItem & {
  kind: 'issue';
  assignedToViewer: boolean;
  /** The due day, `YYYY-MM-DD`. GitHub issues carry none. */
  dueAt?: string;
};

export type WorkItem = WorkSession | WorkPullRequest | WorkIssue;

export type WorkAgent = {
  id: string;
  name: string;
  connectionId?: WorkConnectionId;
  /** Undefined while the state of its runtime is not known. */
  online?: boolean;
  working: number;
  waiting: number;
};
