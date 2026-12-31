import { t } from '@app/lib/i18n';
import { useChannelTab } from '@channel/Channel/ChannelTabContext';
import { SplitHeaderRight } from '@components/app/split-layout/components/SplitHeader';
import { UserGroup } from '@core/component/UserGroup';
import { useChannel } from '@core/context/channels';
import { isMobile } from '@core/mobile/isMobile';
import { getDisplayName, tryRoxId } from '@core/user';
import PhoneIcon from '@icon/system/regular/phone.svg';
import { useActiveCallQuery, useLiveCallRecordQuery } from '@queries/call/call';
import { Telemetry } from '@rox-one/observability';
import { Button } from '@ui';
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  Match,
  on,
  Show,
  Switch,
} from 'solid-js';
import { CallOverlay } from './CallOverlay';
import { joinFailureMessage } from './call-lifecycle';
import { getCallJoinTab, getCallLeaveTab } from './call-tabs';
import { CallDiscussionContent } from './discussion/CallDiscussionContent';
import { callDiscussionOf } from './discussion/call-discussion';
import { useCall } from './use-call';
import { ActiveCallHeader } from './views/ActiveCallHeader';

type CallJoinFailure = { callId: string; message: string };

function participantFirstName(id: string): string {
  const fullName = getDisplayName(tryRoxId(id));
  return fullName.trim().split(/\s+/)[0] || fullName || t('calls.someone');
}

function ParticipantNamesLine(props: { ids: string[] }) {
  const line = createMemo(() => {
    const [first, second] = props.ids.slice(0, 2).map(participantFirstName);
    if (second === undefined)
      return t('callControls.oneInCall', { name: first });
    return props.ids.length === 2
      ? t('callControls.twoInCall', { first, second })
      : t('callControls.moreInCall', {
          count: props.ids.length - 2,
          first,
          second,
        });
  });

  return (
    <Show when={props.ids.length > 0}>
      <p class="max-w-sm text-sm text-ink-muted">{line()}</p>
    </Show>
  );
}

function JoinCallEmptyState(props: {
  channelId: string;
  callId?: string;
  isJoining: boolean;
  onJoin: (callId?: string) => void;
}) {
  const activeCallQuery = useActiveCallQuery(() => props.channelId);
  const callRecordQuery = useLiveCallRecordQuery(
    () => props.callId ?? activeCallQuery.data?.callId ?? ''
  );
  const participantIds = createMemo(
    () =>
      callRecordQuery.data?.participants
        .filter((participant) => !participant.leftAt)
        .map((participant) => participant.userId) ?? []
  );

  return (
    <div class="flex size-full flex-col items-center justify-center gap-5 px-6 text-center text-ink">
      <div class="flex flex-col items-center gap-3">
        <UserGroup
          userIds={participantIds()}
          maxUsers={5}
          size="lg"
          suppressClick
          showTooltip
        />
        <div class="flex flex-col items-center gap-1">
          <h2 class="text-lg font-semibold">{t('channelUi.callInProgress')}</h2>
          <ParticipantNamesLine ids={participantIds()} />
        </div>
      </div>

      <Button
        variant="primary"
        size="lg"
        class="px-5"
        onClick={() =>
          props.onJoin(props.callId ?? activeCallQuery.data?.callId)
        }
        disabled={props.isJoining}
      >
        <PhoneIcon class="size-5" />
        {props.isJoining ? t('channelUi.connecting') : t('channelUi.joinCall')}
      </Button>
    </div>
  );
}

export function ChannelCallTab(props: {
  channelId: string;
  /** A sidebar selection stays bound to this session even if another starts. */
  callId?: string;
  /**
   * When true, show a "Joining call…" placeholder if we aren't yet
   * connected to this channel's call. Used for auto-join flows (e.g.
   * `?join_call=true` deep links) so the tab can render meaningful
   * content before the join request lands.
   */
  pendingJoin?: Accessor<boolean>;
}) {
  const { setActiveTab } = useChannelTab();
  let leaving = false;

  // Match ChannelCallButton / ChannelCallAutoJoin so leaving from the
  // overlay (or disconnect) switches back to Messages — not only when
  // the join was initiated from the header button.
  const call = useCall(() => props.channelId, {
    callId: () => props.callId,
    onJoin: () => {
      // A targeted waiting room owns failure and retry, including on native.
      if (!props.callId) setActiveTab(getCallJoinTab());
    },
    onLeave: () => setActiveTab(getCallLeaveTab()),
  });

  const record = useLiveCallRecordQuery(
    () => call.callCtx.activeCallId() ?? ''
  );
  const discussion = () =>
    callDiscussionOf(record, call.callCtx.activeCallId());
  const channel = useChannel(props.channelId);
  const [outsideCount, setOutsideCount] = createSignal(0);
  const [failedJoin, setFailedJoin] = createSignal<CallJoinFailure>();
  const isInSelectedCall = () =>
    call.isInThisChannel() &&
    (!props.callId || call.callCtx.activeCallId() === props.callId);

  // Another control can connect this session; retire failures at that media transition.
  createEffect(
    on(isInSelectedCall, (connected) => {
      if (connected) setFailedJoin(undefined);
    })
  );

  const joinError = () => {
    if (isInSelectedCall()) return null;
    const sessionError = call.joinError();
    if (sessionError || !props.callId) return sessionError;
    const failure = failedJoin();
    return failure?.callId === props.callId ? failure.message : null;
  };

  async function handleJoin(callId = props.callId) {
    const previousError = joinError();
    if (callId && previousError) {
      setFailedJoin({ callId, message: previousError });
    }
    try {
      await call.joinCall(
        'user',
        callId ? { kind: 'join', callId } : undefined
      );
      if (callId === props.callId && isInSelectedCall()) {
        setActiveTab(getCallJoinTab());
      }
    } catch (error) {
      // A different selected session must never inherit this attempt's error.
      if (callId && callId === props.callId) {
        setFailedJoin({
          callId,
          message: joinFailureMessage(error, { kind: 'join', callId }),
        });
      }
      console.error('Failed to join call', error);
    }
  }

  // Leaving keeps the user in this channel (onLeave switches to Messages),
  // even when their hangup ends the call.
  async function handleLeave() {
    if (leaving) return;
    leaving = true;
    const callId = call.callCtx.activeCallId();
    try {
      await Telemetry.span('call.leave', async (span) => {
        if (callId) span.setAttr('call.id', callId);
        const result = await call.leaveCall();
        span.setAttr('call.leave.ended', result?.callEnded ?? false);
      });
    } finally {
      leaving = false;
    }
  }

  return (
    <Switch
      fallback={
        <JoinCallEmptyState
          channelId={props.channelId}
          callId={props.callId}
          isJoining={call.isJoining()}
          onJoin={handleJoin}
        />
      }
    >
      <Match when={isInSelectedCall()}>
        <div class="size-full min-h-0">
          <Show when={isMobile()}>
            <SplitHeaderRight>
              <ActiveCallHeader channelId={props.channelId} />
            </SplitHeaderRight>
          </Show>
          <CallOverlay
            onLeave={handleLeave}
            sharingChannelName={
              discussion()?.kind === 'channel_thread'
                ? (channel()?.name ?? undefined)
                : undefined
            }
            discussion={{
              opensByDefault: () =>
                !isMobile() && discussion()?.kind === 'channel_thread',
              hasUpdates: () => outsideCount() > 0,
              render: (panel) => (
                <CallDiscussionContent
                  discussion={discussion}
                  access={{ kind: 'member' }}
                  panel={panel}
                  onViewChannel={() => setActiveTab('messages')}
                  onOutsideCountChange={setOutsideCount}
                />
              ),
            }}
          />
        </div>
      </Match>
      <Match when={joinError()}>
        <div class="flex size-full flex-col items-center justify-center gap-3 text-ink-muted px-4">
          <p class="text-center">{joinError()}</p>
          <Show when={call.isJoining()}>
            <p class="text-xs text-ink-extra-muted animate-pulse">
              {t('calls.connecting')}
            </p>
          </Show>
          <button
            type="button"
            onClick={() => handleJoin()}
            disabled={call.isJoining()}
            class="rounded-lg bg-surface-2 px-4 py-2 text-sm text-ink hover:bg-surface-3 transition-colors disabled:opacity-50 disabled:pointer-events-none"
          >
            {t('calls.tryAgain')}
          </button>
        </div>
      </Match>
      <Match when={props.pendingJoin?.()}>
        <div class="flex size-full items-center justify-center text-ink-muted">
          {t('callControls.joining')}
        </div>
      </Match>
    </Switch>
  );
}
