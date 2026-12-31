import { t } from '@app/lib/i18n';
import { usePending } from '@app/observability/flow';
import { EmphasizedText } from '@core/component/EmphasizedText';
import { toast } from '@core/component/Toast/Toast';
import { fireAndForget } from '@core/util/fireAndForget';
import { thrownResultErrorHasCode } from '@core/util/result';
import {
  useJoinTeamByInviteLinkMutation,
  useTeamByInviteLinkQuery,
} from '@queries/team/invite-link';
import { useOwnCurrentTeamQuery } from '@queries/team/teams';
import { useNavigate } from '@solidjs/router';
import { createSignal, Match, Show, Switch } from 'solid-js';
import { confirmJoiningTeam } from './confirm-join-team';
import { InviteAction, InviteLoading, InviteMessage } from './invite-card';

/**
 * The page a team's shareable invite link opens, for a signed-in user: names
 * the team and joins it on confirmation. Someone already on that team (back
 * on the link after joining) is told so instead of being asked to join again.
 */
export function TeamInviteLinkAcceptance(props: { token: string }) {
  const navigate = useNavigate();
  const teamQuery = useTeamByInviteLinkQuery(
    () => props.token,
    () => true
  );
  const membershipQuery = useOwnCurrentTeamQuery();
  // Keep the team on screen through a failed refetch; only a link the server
  // says is gone is "not valid".
  const team = () => (teamQuery.isPending ? undefined : teamQuery.data);
  const teamName = () => team()?.team_name ?? '';
  // Whether the viewer's own team is the linked one, from the page's own read
  // (a cached team can predate leaving it). A read that failed, or never ran
  // (paused offline), means joining decides.
  const alreadyMember = () => {
    const linked = team();
    if (!linked || !membershipQuery.isSuccess) return false;
    return membershipQuery.data?.team.id === linked.team_id;
  };
  usePending('team_invite.link', () => teamQuery.isPending);

  const joinMutation = useJoinTeamByInviteLinkMutation({
    onSuccess: (result) => {
      toast.success(
        result.already_member
          ? t('teamInvites.alreadyOn', { team: teamName() })
          : t('teamInvites.joined', { team: teamName() })
      );
      navigate('/', { replace: true });
    },
  });
  // Asking first reads billing and may open a dialog; a second click in the
  // meantime opens no second dialog and sends no second join.
  const [confirming, setConfirming] = createSignal(false);
  const joining = () => confirming() || joinMutation.isPending;
  const join = async () => {
    if (joining()) return;
    setConfirming(true);
    try {
      if (!(await confirmJoiningTeam(teamName()))) return;
      joinMutation.mutate({ token: props.token });
    } finally {
      setConfirming(false);
    }
  };
  const linkGone = () =>
    thrownResultErrorHasCode(teamQuery.error, 'NOT_FOUND') ||
    thrownResultErrorHasCode(joinMutation.error, 'NOT_FOUND');
  const joinConflict = () =>
    joinMutation.isError &&
    thrownResultErrorHasCode(joinMutation.error, 'CONFLICT');
  // An answer that needs no membership: the trace stops timing the read
  // behind it. While the link loads, both reads hold the view, so it never
  // settles between them.
  const answered = () =>
    linkGone() || joinConflict() || (!teamQuery.isPending && !team());
  const waitingOnMembership = () => !answered() && membershipQuery.isLoading;
  usePending('team_invite.membership', waitingOnMembership);

  return (
    <Switch>
      <Match when={teamQuery.isPending}>
        <InviteLoading />
      </Match>
      <Match when={linkGone()}>
        <Outcome
          title={t('teamInvites.linkGoneTitle')}
          body={t('teamInvites.linkGoneBody')}
        />
      </Match>
      <Match when={joinConflict()}>
        <Outcome
          title={t('teamInvites.anotherTeamTitle')}
          body={t('teamInvites.anotherTeamBody')}
        />
      </Match>
      <Match when={!team()}>
        <Outcome
          title={t('teamInvites.loadFailedTitle')}
          body={t('teamInvites.loadFailedBody')}
        />
      </Match>
      <Match when={waitingOnMembership()}>
        <InviteLoading />
      </Match>
      <Match when={alreadyMember()}>
        <Outcome
          title={t('teamInvites.alreadyTitle', { team: teamName() })}
          body={t('teamInvites.alreadyBody', { team: teamName() })}
        />
      </Match>
      <Match when={team()}>
        <InviteMessage
          title={t('teamInvites.joinTitle', { team: teamName() })}
          body={
            <EmphasizedText
              text={(em) => t('teamInvites.linkBody', { team: em(teamName()) })}
            />
          }
        >
          <InviteAction
            label={t('teamInvites.joinTeam')}
            pending={joining()}
            disabled={joining()}
            onClick={() => fireAndForget(join(), 'team-invite')}
          />
          <Show when={joinMutation.isError}>
            <p class="text-sm text-failure-ink" role="alert">
              {t('teamInvites.joinFailed')}
            </p>
          </Show>
        </InviteMessage>
      </Match>
    </Switch>
  );
}

function Outcome(props: { title: string; body: string }) {
  const navigate = useNavigate();
  return (
    <InviteMessage title={props.title} body={props.body}>
      <InviteAction
        label={t('teamInvites.goHome')}
        onClick={() => navigate('/')}
      />
    </InviteMessage>
  );
}
