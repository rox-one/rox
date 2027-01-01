import { t } from '@app/lib/i18n';
import { toast } from '@core/component/Toast/Toast';
import { fireAndForget } from '@core/util/fireAndForget';
import type {
  AskedQuestion,
  QuestionAnswer,
} from '@service-scheduled-action/generated/schemas';
import { createSignal } from 'solid-js';
import { match } from 'ts-pattern';
import { openTwin } from '../open-twin';
import { answerAskedQuestion } from '../queries/initiative-questions';
import { QuestionCard } from './question-card';

const whyNotKept = (status: number) =>
  match(status)
    .with(404, () => t('botInitiative.questionGone'))
    .with(409, () => t('botInitiative.answeredAlready'))
    .with(422, () => t('botInitiative.profileFull'))
    .otherwise(() => t('botInitiative.failed'));

/** The owner's answer to what their bot asked about them. */
export function QuestionAnswers(props: {
  botId: string;
  question: AskedQuestion;
}) {
  const [saving, setSaving] = createSignal(false);
  const [said, setSaid] = createSignal<string>();

  const answer = async (chosen: QuestionAnswer) => {
    setSaving(true);
    const sent = await answerAskedQuestion(
      props.botId,
      props.question.id,
      chosen
    );
    if (!sent.ok) toast.failure(whyNotKept(sent.status));
    else if (chosen.answer === 'tell') setSaid(chosen.text);
    setSaving(false);
  };

  return (
    <QuestionCard
      question={props.question}
      saving={saving()}
      said={said()}
      onAnswer={(chosen) => fireAndForget(answer(chosen), 'bot-profile')}
      onOpenProfile={openTwin}
    />
  );
}
