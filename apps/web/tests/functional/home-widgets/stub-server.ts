import { type Page, test } from '@playwright/test';
import type { HomeWidgetId } from '../../../src/features/home/bento/types';
import type { FoldedMessage } from '../../../src/lib/service-clients/service-agent-fold/generated/types';
import type { ControlRequest } from '../../../src/lib/service-clients/service-agent-harness/generated/schemas';
import type {
  GitlabMergeRequest,
  HomeLayout,
  HomeSurfaceReport,
  HomeWidgetSettings,
  HomeWidgetSettingsPatch,
} from '../../../src/lib/service-clients/service-auth/generated/schemas';
import type { TeamMemberPresence } from '../../../src/lib/service-clients/service-connection/generated/schemas';
import type { DraftReplyResponse } from '../../../src/lib/service-clients/service-email/generated/schemas';
import type { SavedQuery } from '../../../src/lib/service-clients/service-storage/generated/schemas/savedQuery';
import type { SoupItemFieldsFragment } from '../../../src/lib/service-clients/service-storage/graphql/generated/graphql';
import { routeFlagPig } from '../../flagpig-fake';
import {
  CALENDARS,
  call,
  occurrence,
  type StubCall,
  type StubMeeting,
} from './calendar-stub';
import { answerDatabases, type StubOrder } from './database-stub';
import { GITHUB_USER, pullRequest, type StubPullRequest } from './github-stub';
import { answerProfile, type StubProfile } from './profile-stub';
import { type StubTask, task } from './task-stub';

const VIEWER = 'macro|viewer@example.com';
const LINK_ID = '01a2f000-0000-7000-8000-000000000001';
const EPOCH = new Date(0).toISOString();
const BACKEND_PATH =
  /^\/(agent-harness|auth|cognition|connection-gateway|contacts|dss|email|notification|static-file)\//;

const minutesAgo = (minutes: number) =>
  new Date(Date.now() - minutes * 60_000).toISOString();

const inbox = (needsReauth: boolean) => ({
  id: LINK_ID,
  rox_id: VIEWER,
  fusionauth_user_id: 'viewer',
  email_address: 'viewer@example.com',
  provider: 'GMAIL',
  is_own: true,
  is_primary: true,
  is_sync_active: true,
  removing: false,
  needs_reauth: needsReauth,
  needs_calendar_permission: false,
  calendar_disabled: false,
  has_calendar_data: false,
  sync_status: 'UP_TO_DATE',
  settings: {},
  created_at: EPOCH,
  updated_at: EPOCH,
});

const shared = {
  frecencyScore: null,
  isFavorited: false,
  properties: [],
  notifications: [],
  viewedAt: null,
};

export type StubLetter = {
  id: string;
  subject: string;
  sender: string;
  minutes: number;
  needsReply?: boolean;
  needsFollowUp?: boolean;
  dueOn?: string;
};

function letter(stub: StubLetter) {
  const at = minutesAgo(stub.minutes);
  return {
    ...shared,
    __typename: 'GraphqlSoupEmailThread',
    id: stub.id,
    entityType: 'EMAIL_THREAD',
    displayName: stub.subject,
    emailName: stub.subject,
    providerId: null,
    linkId: LINK_ID,
    ownerId: VIEWER,
    inboxVisible: true,
    hasReceivedMail: true,
    isRead: false,
    isSignal: true,
    isImportant: false,
    isDraft: false,
    projectId: null,
    createdAt: at,
    updatedAt: at,
    latestInboundMessageTs: at,
    latestOutboundMessageTs: null,
    latestNonSpamMessageTs: at,
    reminderReturnedAt: null,
    participants: [
      {
        contactId: null,
        linkId: LINK_ID,
        name: stub.sender,
        email: 'sender@example.com',
        sfsPhotoUrl: null,
      },
    ],
    attachments: [],
    labels: [],
    snippet: null,
    senderEmail: 'sender@example.com',
    senderName: stub.sender,
    senderPhotoUrl: null,
  } satisfies Partial<SoupItemFieldsFragment> & Record<string, unknown>;
}

const focusLetter = (stub: StubLetter) => ({
  ...letter(stub),
  focus: {
    category: 'CORRESPONDENCE',
    importance: 'HIGH',
    needsReply: stub.needsReply ?? false,
    needsFollowUp: stub.needsFollowUp ?? false,
    importanceTrend: null,
    dueOn: stub.dueOn ?? null,
  },
});

export type StubSession = {
  id: string;
  name: string;
  minutes: number;
  turnState?: 'blocked' | 'running';
  /** The viewer unless it says another. */
  ownerId?: string;
  messages: FoldedMessage[];
  canEdit?: boolean;
  /** The server refuses the session's history. */
  refused?: boolean;
  /** When it began and last worked, in place of `minutes`. */
  worked?: [began: string, last: string];
  /** Where its agent runs, and the branch it works on. */
  harness?: string;
  branch?: string;
  pullRequestUrl?: string;
};

const session = (stub: StubSession) => ({
  ...shared,
  __typename: 'GraphqlSoupAgentSession',
  id: stub.id,
  entityType: 'AGENT_SESSION',
  displayName: stub.name,
  sessionName: stub.name,
  archivedBy: null,
  archivedAt: null,
  ownerId: VIEWER,
  botId: null,
  harness: stub.harness ?? 'in-memory',
  repoUrl: null,
  repoBranch: null,
  pullRequestUrl: stub.pullRequestUrl ?? null,
  workingBranch: stub.branch ?? null,
  pullRequestState: null,
  pullRequestId: null,
  turnState: stub.turnState ?? 'idle',
  bot: null,
  threadId: null,
  source: null,
  visibility: 'private',
  ownerFollows: true,
  status: 'idle',
  createdAt: stub.worked?.[0] ?? minutesAgo(stub.minutes + 30),
  updatedAt: stub.worked?.[1] ?? minutesAgo(stub.minutes),
});

type Part = FoldedMessage['parts'][number];

export const message = (
  turn: number,
  author: 'user' | 'agent',
  text: string,
  extra: { parts?: Part[]; stop?: FoldedMessage['stop'] } = {}
): FoldedMessage => ({
  agentSessionId: 'session',
  key: `${turn}:${author}`,
  turn,
  author:
    author === 'user' ? { kind: 'user', userId: VIEWER } : { kind: 'agent' },
  requestId: null,
  parts: [{ kind: 'text', text }, ...(extra.parts ?? [])],
  stop: extra.stop ?? null,
  pending: false,
  segments: [],
  phase: null,
  postedAt: null,
});

/** Every widget, so that one a test does not name stays hidden. */
const HOME_WIDGETS: HomeWidgetId[] = [
  'mac-status',
  'ask-rox',
  'recent-sessions',
  'shortcuts',
  'video-lessons',
  'drive-pinned',
  'drive-recent',
  'team-chats',
  'my-tasks',
  'agents-mail',
  'pinned-bases',
  'crm-pipeline',
  'today-calendar',
  'feed',
  'mail-assistant',
  'session-review',
  'team-online',
  'day-timeline',
  'day-summary',
  'work-factory',
  'first-steps',
];

export type StubState = {
  inboxes: 'connected' | 'expired' | 'none' | 'refused' | 'broken';
  letters: StubLetter[];
  sessions: StubSession[];
  settings: Required<{
    [K in keyof HomeWidgetSettings]: Required<
      NonNullable<HomeWidgetSettings[K]>
    >;
  }>;
  draft: DraftReplyResponse | 'fail';
  /** The widgets on Home; the mail and sessions ones unless it says others. */
  shown?: HomeWidgetId[];
  /** Nobody arranged this Home; `shown` is not read. */
  unarranged?: boolean;
  /** What the account holds and is called; no answer without it. */
  account?: { handle?: string; documents: number; taken?: string };
  meetings?: StubMeeting[];
  calls?: StubCall[];
  tasks?: StubTask[];
  /** The pull requests of the linked GitHub account; none is linked without. */
  github?: StubPullRequest[] | 'broken';
  /** Merge requests of the connected GitLab account; none is without. */
  gitlab?: GitlabMergeRequest[] | 'refused';
  team?: TeamMemberPresence[];
  /** What Rox understood about the person; no answer without it. */
  profile?: StubProfile;
  /** Rows of the person's database; they have no database without. */
  orders?: StubOrder[];
  /** Names the server knows, by account id. */
  names?: Record<string, [first: string, last: string]>;
  /** Holds the names back until it resolves, as a slow server does. */
  namesAfter?: Promise<void>;
};

export type StubServer = {
  state: StubState;
  drafts: string[];
  prompts: { sessionId: string; request: ControlRequest }[];
  /** The answers to held tool calls. */
  approvals: { approvalId: string; answer: string }[];
  patches: HomeWidgetSettingsPatch[];
  reports: HomeSurfaceReport[];
  /** Arrangements of Home that were saved. */
  layouts: HomeLayout[];
  /** Questions saved for charts. */
  questions: SavedQuery[];
  /** Prompts the person put away on any device. */
  dismissed: string[];
  /** Requests that would send a letter. */
  sent: string[];
  errors: string[];
};

const layout = (shown: HomeWidgetId[]): HomeLayout => ({
  widgets: [
    ...shown.map((id) => ({
      id,
      enabled: true,
      span: /^(day|work|first)-/.test(id)
        ? ('full' as const)
        : ('1/2' as const),
    })),
    ...HOME_WIDGETS.filter((id) => !shown.includes(id)).map((id) => ({
      id,
      enabled: false,
      span: '1/2' as const,
    })),
  ],
});

const SENDS_MAIL = /\/(send|schedule)\b|SendEmail|ScheduleEmail/;

/**
 * Answers the two widgets' reads from memory, and records every write. A
 * setting that is saved is served again after a reload.
 */
export async function stubServer(
  page: Page,
  state: StubState,
  flags: Record<string, boolean> = {}
): Promise<StubServer> {
  const server: StubServer = {
    state,
    drafts: [],
    prompts: [],
    approvals: [],
    patches: [],
    reports: [],
    layouts: [],
    questions: [],
    dismissed: [],
    sent: [],
    errors: [],
  };
  page.on('pageerror', (error) => server.errors.push(error.message));
  await page.routeWebSocket('**', (socket) => socket.close());
  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    if (url.origin !== new URL(test.info().project.use.baseURL!).origin) {
      await route.abort();
      return;
    }
    if (!BACKEND_PATH.test(url.pathname)) {
      await route.continue();
      return;
    }
    const { pathname } = url;
    if (method !== 'GET' && SENDS_MAIL.test(pathname))
      server.sent.push(pathname);

    if (pathname.endsWith('/home-layout')) {
      if (method === 'PUT') {
        const saved: HomeLayout = request.postDataJSON();
        server.layouts.push(saved);
        await route.fulfill({ json: saved });
        return;
      }
      const shown = state.shown ?? ['mail-assistant', 'session-review'];
      await route.fulfill({
        json: {
          canEditTeam: false,
          personal:
            server.layouts.at(-1) ??
            (state.unarranged ? undefined : layout(shown)),
        },
      });
      return;
    }
    const { orders } = state;
    if (
      orders &&
      (await answerDatabases(route, {
        viewer: VIEWER,
        orders,
        saved: server.questions,
      }))
    )
      return;
    if (pathname === '/cognition/onboarding/prompts') {
      await route.fulfill({ json: { dismissed: server.dismissed } });
      return;
    }
    const prompt = /^\/cognition\/onboarding\/prompts\/([^/]+)\/dismiss$/.exec(
      pathname
    );
    if (prompt) {
      server.dismissed.push(decodeURIComponent(prompt[1]!));
      await route.fulfill({ status: 204 });
      return;
    }
    if (state.profile && (await answerProfile(route, state.profile))) return;
    const { account } = state;
    if (account && pathname === '/auth/user/legacy_user_permissions') {
      await route.fulfill({
        json: {
          userId: 'macro|viewer@example.com',
          email: 'viewer@example.com',
          permissions: [],
          handle: account.handle,
        },
      });
      return;
    }
    if (account && pathname === '/auth/user/quota') {
      await route.fulfill({
        json: {
          quota_bytes: 1024 ** 4,
          used_bytes: 0,
          usage_complete: true,
          documents: account.documents,
        },
      });
      return;
    }
    if (account && pathname === '/auth/user/handle') {
      const { handle }: { handle: string } = request.postDataJSON();
      if (handle === account.taken) {
        await route.fulfill({ status: 409, json: { code: 'handle_taken' } });
        return;
      }
      account.handle = handle;
      await route.fulfill({ json: { handle, address: `${handle}@rox.one` } });
      return;
    }
    if (pathname === '/auth/user/home-widgets') {
      if (method === 'PATCH') {
        const patch: HomeWidgetSettingsPatch = request.postDataJSON();
        server.patches.push(patch);
        Object.assign(state.settings.mail, patch.mail);
        Object.assign(state.settings.sessions, patch.sessions);
        Object.assign(state.settings.tracking, patch.tracking);
        await route.fulfill({ json: state.settings });
        return;
      }
      await route.fulfill({
        json: { settings: state.settings, surfaces: [], actions: [] },
      });
      return;
    }
    if (pathname === '/auth/user/home-widgets/report') {
      server.reports.push(request.postDataJSON());
      await route.fulfill({ status: 204 });
      return;
    }
    if (state.team && pathname === '/auth/team') {
      await route.fulfill({
        json: { team: { id: 'team', name: 'Team' }, members: [] },
      });
      return;
    }
    if (state.team && pathname === '/connection-gateway/team/presence') {
      await route.fulfill({
        json: { checkedAt: new Date().toISOString(), members: state.team },
      });
      return;
    }
    if (pathname === '/auth/user/get_names_with_email') {
      await state.namesAfter;
      const names = Object.entries(state.names ?? {}).map(
        ([id, [first_name, last_name]]) => ({ id, first_name, last_name })
      );
      await route.fulfill({ json: { names } });
      return;
    }
    if (pathname === '/auth/link/github/status') {
      await route.fulfill(
        state.github
          ? {
              json: {
                github_user_id: GITHUB_USER.id,
                github_username: GITHUB_USER.login,
                reauthentication_required: false,
              },
            }
          : { status: 404, json: { message: 'no link' } }
      );
      return;
    }
    if (pathname === '/agent-harness/agent-repositories') {
      await route.fulfill({
        json: { repositories: [{ url: 'https://github.com/acme/shop' }] },
      });
      return;
    }
    if (pathname === '/auth/gitlab/connection') {
      const connection = state.gitlab && {
        host: 'https://gitlab.com',
        username: 'anna',
        updatedAt: '2026-01-01T00:00:00Z',
      };
      await route.fulfill({ json: { connection: connection ?? null } });
      return;
    }
    if (pathname === '/auth/gitlab/merge_requests') {
      await route.fulfill(
        state.gitlab === 'refused'
          ? { status: 409, json: { code: 'token_refused', message: 'no' } }
          : { json: { mergeRequests: state.gitlab ?? [], hasMore: false } }
      );
      return;
    }
    if (pathname === '/auth/gitlab/issues') {
      await route.fulfill({ json: { issues: [], hasMore: false } });
      return;
    }
    if (pathname === '/auth/github_issues/search') {
      await route.fulfill({ json: { issues: [], totalCount: 0 } });
      return;
    }
    if (pathname === '/auth/github_pull_requests/mergeability') {
      await route.fulfill({ status: 503, json: { message: 'no' } });
      return;
    }
    if (pathname === '/email/email/links') {
      if (state.inboxes === 'refused' || state.inboxes === 'broken') {
        await route.fulfill({
          status: state.inboxes === 'refused' ? 403 : 500,
          json: { message: 'no' },
        });
        return;
      }
      const links =
        state.inboxes === 'none' ? [] : [inbox(state.inboxes === 'expired')];
      await route.fulfill({ json: { links } });
      return;
    }
    const draft = /^\/email\/email\/threads\/([^/]+)\/draft-reply$/.exec(
      pathname
    );
    if (draft && method === 'POST') {
      server.drafts.push(decodeURIComponent(draft[1]!));
      await (state.draft === 'fail'
        ? route.fulfill({ status: 500, json: {} })
        : route.fulfill({ json: state.draft }));
      return;
    }
    const agent = /^\/agent-harness\/agent-sessions\/([^/]+)(\/.*)?$/.exec(
      pathname
    );
    const known = state.sessions.find(({ id }) => id === agent?.[1]);
    if (agent && known) {
      if (known.refused) {
        await route.fulfill({ status: 401, json: { message: 'no' } });
        return;
      }
      if (agent[2] === '/log/folded') {
        await route.fulfill({ json: { messages: known.messages } });
        return;
      }
      if (agent[2] === '/control' && method === 'POST') {
        const control: ControlRequest = request.postDataJSON();
        server.prompts.push({ sessionId: known.id, request: control });
        await route.fulfill({ json: { status: 'accepted' } });
        return;
      }
      const held = /^\/tool-approvals\/([^/]+)$/.exec(agent[2] ?? '');
      if (held && method === 'POST') {
        const { answer } = request.postDataJSON();
        server.approvals.push({ approvalId: held[1]!, answer });
        await route.fulfill({ json: { status: 'approved' } });
        return;
      }
      if (!agent[2]) {
        await route.fulfill({
          json: {
            id: known.id,
            canEdit: known.canEdit ?? true,
            ownerId: known.ownerId ?? VIEWER,
          },
        });
        return;
      }
    }
    if (pathname === '/dss/items/soup/graphql') {
      const body: {
        operationName: string;
        variables: { input?: { initial?: { emailView?: string } } };
      } = request.postDataJSON();
      if (SENDS_MAIL.test(body.operationName))
        server.sent.push(body.operationName);
      if (body.operationName === 'EmailFocus') {
        await route.fulfill({
          json: {
            data: {
              user: { id: VIEWER, emailFocus: state.letters.map(focusLetter) },
            },
          },
        });
        return;
      }
      if (body.operationName === 'Calendars') {
        await route.fulfill({
          json: { data: { user: { id: VIEWER, calendars: CALENDARS } } },
        });
        return;
      }
      if (body.operationName === 'CalendarOccurrences') {
        const nodes = (state.meetings ?? []).map((stub) =>
          occurrence(VIEWER, stub)
        );
        await route.fulfill({
          json: {
            data: {
              user: {
                id: VIEWER,
                calendarOccurrences: {
                  hasNextPage: false,
                  endCursor: null,
                  syncStatus: 'READY',
                  nodes,
                  watermark: [],
                },
              },
            },
          },
        });
        return;
      }
      // Only the list of pull requests names the source it wants.
      const asksGithub = request.postData()?.includes('github_pull_request');
      if (asksGithub && state.github === 'broken') {
        await route.fulfill({ status: 500, json: { message: 'no' } });
        return;
      }
      if (['Soup', 'SoupPreviewPage'].includes(body.operationName)) {
        const items =
          body.variables.input?.initial?.emailView === 'INBOX'
            ? state.letters.map(letter)
            : [
                ...state.sessions.map(session),
                ...(Array.isArray(state.github)
                  ? state.github.map(pullRequest)
                  : []),
                ...(state.calls ?? []).map((stub) => call(VIEWER, stub)),
                ...(state.tasks ?? []).map((stub) => task(VIEWER, stub)),
              ];
        await route.fulfill({
          json: {
            data: {
              user: {
                id: VIEWER,
                soup: { items, stamps: [], nextCursor: null },
              },
            },
          },
        });
        return;
      }
    }
    await route.fulfill({ json: method === 'GET' ? [] : {} });
  });
  await routeFlagPig(page, {
    'disable-browser-turso-cache': true,
    'enable-email-focus': true,
    'enable-email-draft-reply': true,
    ...flags,
  });
  return server;
}
