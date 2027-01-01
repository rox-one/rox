import { formatLocale, t } from '@app/lib/i18n';
import { toast } from '@core/component/Toast/Toast';
import { fireAndForget } from '@core/util/fireAndForget';
import type {
  BroughtProposal,
  DeclineScope,
  ProposalAnswer,
} from '@service-scheduled-action/generated/schemas';
import { Button, Dropdown } from '@ui';
import { createSignal, For, Match, Show, Switch } from 'solid-js';
import { match } from 'ts-pattern';
import {
  canTakeBack,
  DECLINE_SCOPES,
  LATER,
  shownTitle,
} from '../core/initiative-answers';
import { answerBroughtProposal } from '../queries/initiative-answers';

function returnTime(iso: string): string {
  return new Intl.DateTimeFormat(formatLocale(), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(iso));
}

function declinedText(proposal: BroughtProposal): string {
  const scope: DeclineScope = proposal.declined ?? 'this';
  return match(scope)
    .with('this', () => t('botInitiative.declinedThis'))
    .with('similar', () => t('botInitiative.declinedSimilar'))
    .with('kind', () =>
      t('botInitiative.declinedKind', {
        kind: t(`botProfile.initiativeKind_${proposal.kind}`),
      })
    )
    .exhaustive(() => t('botInitiative.declinedThis'));
}

/** What became of an answered proposal, in one line. */
function answeredText(proposal: BroughtProposal): string {
  return match(proposal.state)
    .with('open', () => '')
    .with('accepted', () => t('botInitiative.accepted'))
    .with('postponed', () =>
      proposal.postponedUntil
        ? t('botInitiative.postponed', {
            when: returnTime(proposal.postponedUntil),
          })
        : t('botInitiative.postponedOnly')
    )
    .with('declined', () => declinedText(proposal))
    .exhaustive(() => '');
}

function AnswerMenu(props: {
  label: string;
  /** The same with the proposal's name, when several stand together. */
  fullLabel: string;
  disabled: boolean;
  options: { label: string; answer: ProposalAnswer }[];
  onAnswer(answer: ProposalAnswer): void;
}) {
  return (
    <Dropdown placement="bottom-start">
      <Dropdown.Trigger
        variant="ghost"
        size="sm"
        aria-label={props.fullLabel}
        disabled={props.disabled}
      >
        {props.label}
      </Dropdown.Trigger>
      <Dropdown.Content class="min-w-52">
        <Dropdown.Group>
          <For each={props.options}>
            {(option) => (
              <Dropdown.Item onSelect={() => props.onAnswer(option.answer)}>
                {option.label}
              </Dropdown.Item>
            )}
          </For>
        </Dropdown.Group>
      </Dropdown.Content>
    </Dropdown>
  );
}

function ProposalRow(props: {
  proposal: BroughtProposal;
  title: string;
  /** Whether others stand beside it, so each needs its name. */
  named: boolean;
  disabled: boolean;
  onAnswer(answer: ProposalAnswer): void;
}) {
  const full = (label: string) => `${label}: ${props.title}`;
  const later = () =>
    LATER.map((until) => ({
      label: t(`botInitiative.later_${until}`),
      answer: { answer: 'postpone', until } as const,
    }));
  const scopes = () =>
    DECLINE_SCOPES.map((scope) => ({
      label: t(`botInitiative.decline_${scope}`, {
        kind: t(`botProfile.initiativeKind_${props.proposal.kind}`),
      }),
      answer: { answer: 'decline', scope } as const,
    }));

  return (
    <li class="grid min-w-0 gap-1" data-proposal-state={props.proposal.state}>
      <Show when={props.named}>
        <span class="text-sm font-medium text-ink break-words">
          {props.title}
        </span>
      </Show>
      <Switch>
        <Match when={props.proposal.state === 'open'}>
          <div class="flex flex-wrap items-center gap-1.5">
            {/* A plain observation has nothing to start. */}
            <Show when={props.proposal.offer}>
              <Button
                variant="secondary"
                size="sm"
                aria-label={full(t('botInitiative.accept'))}
                disabled={props.disabled}
                onClick={() => props.onAnswer({ answer: 'accept' })}
              >
                {t('botInitiative.accept')}
              </Button>
            </Show>
            <AnswerMenu
              label={t('botInitiative.notNow')}
              fullLabel={full(t('botInitiative.notNow'))}
              disabled={props.disabled}
              options={later()}
              onAnswer={props.onAnswer}
            />
            <AnswerMenu
              label={t('botInitiative.noMore')}
              fullLabel={full(t('botInitiative.noMore'))}
              disabled={props.disabled}
              options={scopes()}
              onAnswer={props.onAnswer}
            />
          </div>
        </Match>
        <Match when={true}>
          <div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted">
            <span role="status" class="min-w-0 break-words">
              {answeredText(props.proposal)}
            </span>
            <Show when={canTakeBack(props.proposal)}>
              <Button
                variant="ghost"
                size="sm"
                aria-label={full(t('botInitiative.takeBack'))}
                disabled={props.disabled}
                onClick={() => props.onAnswer({ answer: 'reopen' })}
              >
                {t('botInitiative.takeBack')}
              </Button>
            </Show>
          </div>
        </Match>
      </Switch>
    </li>
  );
}

/** The owner's answers to what one of the bot's messages brought. */
export function ProposalAnswers(props: {
  botId: string;
  proposals: readonly BroughtProposal[];
  /** Posts the owner's own message in the bot's chat. */
  send(text: string): Promise<void>;
}) {
  const [answering, setAnswering] = createSignal(false);

  const keep = async (proposal: BroughtProposal, answer: ProposalAnswer) => {
    const sent = await answerBroughtProposal(props.botId, proposal.id, answer);
    if (sent.ok) return true;
    toast.failure(
      sent.status === 409
        ? t('botInitiative.answeredAlready')
        : t('botInitiative.failed')
    );
    return false;
  };

  const answer = async (proposal: BroughtProposal, chosen: ProposalAnswer) => {
    setAnswering(true);
    const kept = await keep(proposal, chosen);
    // The title is the bot's own text, already safe to show in a message. Only
    // the title: what the bot offers may quote others' mail, and must not
    // become the owner's own words.
    if (kept && chosen.answer === 'accept')
      await ask(proposal, t('botInitiative.ask', { title: proposal.title }));
    setAnswering(false);
  };

  const ask = async (proposal: BroughtProposal, text: string) => {
    try {
      await props.send(text);
    } catch {
      // Nothing was asked for, so it is still open.
      await answerBroughtProposal(props.botId, proposal.id, {
        answer: 'reopen',
      });
      toast.failure(t('botInitiative.askFailed'));
    }
  };

  return (
    <ul aria-label={t('botInitiative.answers')} class="mt-2 grid min-w-0 gap-3">
      <For each={props.proposals}>
        {(proposal) => (
          <ProposalRow
            proposal={proposal}
            title={shownTitle(proposal.title)}
            named={props.proposals.length > 1}
            disabled={answering()}
            onAnswer={(chosen) =>
              fireAndForget(answer(proposal, chosen), 'bot-profile')
            }
          />
        )}
      </For>
    </ul>
  );
}
