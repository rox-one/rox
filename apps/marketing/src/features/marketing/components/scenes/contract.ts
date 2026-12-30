import { createSignal, useContext } from 'solid-js';
import { Turn } from './turn';

/** A single fictional record shared by the inbox, task list and document. */
const due = '14 января';
const time = '9:58';
const title = 'Правки к договору';

export const CONTRACT_MAIL = {
  id: 'edits',
  box: 'work',
  from: 'Марк',
  title,
  task: {
    id: 'T-41',
    createdAt: '13 января, 10:02',
    title: 'Согласовать правки к договору',
    who: 'mark',
    due,
    link: `Письмо «${title}»`,
  },
  text: 'отметил два пункта, посмотрите',
  body: `Посмотрел договор. Нужно поправить срок оплаты в пункте 4 и подпись на последней странице. Согласуем до ${due}?`,
  time,
  at: `13 января, ${time}`,
  unread: true,
} as const;

/** Each page owns its state. Prerendered scenes never mutate a singleton. */
export function createContract() {
  const [linked, setLinked] = createSignal(false);
  const [completed, setCompleted] = createSignal<boolean>();
  const [version, setVersion] = createSignal(0);
  const done = () => completed() === true;
  return {
    version,
    linked,
    done,
    status: () => (done() ? 'Готово' : 'В работе'),
    lastChange: () => {
      if (completed() === undefined)
        return `Задача из письма · ${CONTRACT_MAIL.task.createdAt}`;
      return done()
        ? 'Вы отметили задачу готовой'
        : 'Вы вернули задачу в работу';
    },
    link: () => setLinked(true),
    toggle() {
      setLinked(true);
      setCompleted(!done());
    },
    reset() {
      setLinked(false);
      setCompleted(undefined);
      setVersion((n) => n + 1);
    },
  };
}

export type Contract = ReturnType<typeof createContract>;

export function useContract() {
  return useContext(Turn)?.contract ?? createContract();
}
