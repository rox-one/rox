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
import {
  refreshAskedQuestions,
  useAskedQuestions,
} from '../queries/initiative-questions';

const ProposalAnswers = lazyNamed(
  () => import('./proposal-answers'),
  'ProposalAnswers'
);

const QuestionAnswers = lazyNamed(
  () => import('./question-answers'),
  'QuestionAnswers'
);

/** The server notes what a message brought just after posting it. */
const NOTED_AFTER_MS = 2_000;

/**
 * Shows the owner's answers under each message in which their own bot
 * proposed something or asked about them. Nothing in any other conversation.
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
  const questions = useAskedQuestions(ownBotId);

  const settled = debouncedDependent(
    () => props.latestMessageId,
    NOTED_AFTER_MS
  );
  createEffect(
    on(
      settled,
      () => {
        const id = ownBotId();
        if (!id) return;
        fireAndForget(refreshBroughtProposals(id), 'bot-profile');
        fireAndForget(refreshAskedQuestions(id), 'bot-profile');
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
        const asked = createMemo(() =>
          questions().find((one) => one.messageId === message.messageId)
        );
        return (
          <Show when={ownBotId()}>
            {(id) => (
              <Suspense fallback={null}>
                <Show when={brought().length > 0}>
                  <ProposalAnswers
                    botId={id()}
                    proposals={brought()}
                    send={props.send}
                  />
                </Show>
                <Show when={asked()}>
                  {(question) => (
                    <QuestionAnswers botId={id()} question={question()} />
                  )}
                </Show>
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
