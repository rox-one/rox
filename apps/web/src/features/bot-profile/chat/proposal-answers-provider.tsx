import { MessageAdditionProvider } from '@app/features/channel/Message/context';
import { debouncedDependent } from '@core/util/debounce';
import { fireAndForget } from '@core/util/fireAndForget';
import { lazyNamed } from '@core/util/lazyNamed';
import {
  createEffect,
  createMemo,
  on,
  type ParentProps,
  Show,
  Suspense,
} from 'solid-js';
import { broughtIn } from '../core/initiative-answers';
import { useOwnPersonalBot } from '../queries/bot';
import {
  refreshBroughtProposals,
  useBroughtProposals,
} from '../queries/initiative-answers';

const ProposalAnswers = lazyNamed(
  () => import('./proposal-answers'),
  'ProposalAnswers'
);

/** The server notes what a message brought just after posting it. */
const NOTED_AFTER_MS = 2_000;

/**
 * Shows the owner's answers under each message in which their own bot
 * proposed something. Nothing in any other conversation.
 */
export function ProposalAnswersProvider(
  props: ParentProps<{
    botId: string | undefined;
    /** The last message of the chat. */
    latestMessageId: string | undefined;
    /** Posts the viewer's own message in the chat. */
    send(text: string): Promise<void>;
  }>
) {
  const bot = useOwnPersonalBot(() => props.botId);
  const ownBotId = createMemo(() => bot()?.id);
  const proposals = useBroughtProposals(ownBotId);

  const settled = debouncedDependent(
    () => props.latestMessageId,
    NOTED_AFTER_MS
  );
  createEffect(
    on(
      settled,
      () => {
        const id = ownBotId();
        if (id) fireAndForget(refreshBroughtProposals(id), 'bot-profile');
      },
      { defer: true }
    )
  );

  return (
    <MessageAdditionProvider
      value={(message) => {
        const brought = createMemo(() =>
          broughtIn(proposals(), message.messageId)
        );
        return (
          <Show when={brought().length > 0 && ownBotId()}>
            {(id) => (
              <Suspense fallback={null}>
                <ProposalAnswers
                  botId={id()}
                  proposals={brought()}
                  send={props.send}
                />
              </Suspense>
            )}
          </Show>
        );
      }}
    >
      {props.children}
    </MessageAdditionProvider>
  );
}
