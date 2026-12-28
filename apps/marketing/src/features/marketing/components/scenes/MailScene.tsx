import GmailLogo from '@assets/icons/logo-gmail.svg';
import { createSignal, For } from 'solid-js';
import { SiteIcon } from '../SiteIcon';
import { createScene } from './createScene';
import { hint } from './hint';
import { Fold, Pills } from './parts';

/** The two mailboxes a free account connects, both of them Gmail. */
type Box = 'work' | 'personal';

const MAILS: readonly {
  box: Box;
  from: string;
  title: string;
  text: string;
  time: string;
  /** Date and time as the open letter shows them. */
  at: string;
  unread?: boolean;
}[] = [
  {
    box: 'work',
    from: 'Марк',
    title: 'Правки к договору',
    text: 'отметил два пункта, посмотрите',
    time: 'сейчас',
    at: '13 января, 9:58',
    unread: true,
  },
  {
    box: 'work',
    from: 'Анна',
    title: 'Созвон в 15:00',
    text: 'прислала ссылку и повестку',
    time: '9:42',
    at: '13 января, 9:42',
    unread: true,
  },
  {
    box: 'personal',
    from: 'Лена',
    title: 'Счёт за декабрь',
    text: 'оплата до пятницы',
    time: '9:10',
    at: '13 января, 9:10',
  },
  {
    box: 'personal',
    from: 'Олег',
    title: 'Материалы для сайта',
    text: 'фотографии и тексты в папке',
    time: '8:55',
    at: '13 января, 8:55',
  },
  {
    box: 'work',
    from: 'Анна',
    title: 'Итоги недели',
    text: 'коротко о трёх задачах',
    time: 'вчера',
    at: '12 января, 18:05',
  },
];

const BOXES: Record<Box, string> = { work: 'Рабочий', personal: 'Личный' };

type Filter = 'all' | Box;
const FILTERS: readonly { id: Filter; title: string; about: string }[] = [
  { id: 'all', title: 'Все ящики', about: 'Письма всех ящиков в одном списке' },
  { id: 'work', title: 'Рабочий', about: 'Только рабочий Gmail' },
  { id: 'personal', title: 'Личный', about: 'Только личный Gmail' },
];
/** Before the new letter, with it, then one box after another. */
const STEPS: readonly Filter[] = ['all', 'all', 'work', 'personal'];

/** Letters of several mailboxes in one list, sorted out by box. */
export function MailScene() {
  const scene = createScene({ steps: STEPS.length, rest: 1, interval: 2400 });
  const [tasks, setTasks] = createSignal<readonly string[]>([]);
  const filter = () => STEPS[scene.step()] ?? 'all';
  return (
    <div class="rs-panel rs-mail" ref={scene.ref}>
      <Pills
        label="Почтовый ящик"
        options={FILTERS}
        value={filter()}
        onPick={(id) => scene.go(Math.max(1, STEPS.indexOf(id)))}
      />
      <ul>
        <For each={MAILS}>
          {(mail, index) => {
            const open = () =>
              (filter() === 'all' || filter() === mail.box) &&
              (index() > 0 || scene.step() > 0);
            const done = () => tasks().includes(mail.title);
            return (
              <li>
                <Fold open={open()}>
                  <div
                    class="rs-mail-row"
                    data-unread={mail.unread}
                    ref={hint({
                      icon: 'mail',
                      title: mail.title,
                      note: mail.text,
                      rows: [
                        ['От', mail.from],
                        ['Получено', mail.at],
                        ['Ящик', BOXES[mail.box]],
                        ['Статус', mail.unread ? 'не прочитано' : 'прочитано'],
                      ],
                    })}
                  >
                    <span
                      class="rs-box"
                      data-box={mail.box}
                      ref={hint(`${BOXES[mail.box]} ящик, Gmail`)}
                    >
                      <GmailLogo width="12" height="12" aria-hidden="true" />
                    </span>
                    <span class="rs-mail-text">
                      <b>{mail.from}</b> {mail.title} <span>{mail.text}</span>
                    </span>
                    <time>{mail.time}</time>
                    <button
                      type="button"
                      class="rs-mini"
                      data-done={done()}
                      disabled={!open()}
                      onClick={() => {
                        scene.go(scene.step());
                        setTasks((list) =>
                          list.includes(mail.title)
                            ? list.filter((title) => title !== mail.title)
                            : [...list, mail.title]
                        );
                      }}
                      aria-pressed={done()}
                      ref={hint(() =>
                        done()
                          ? 'Задача связана с письмом'
                          : 'Завести задачу из письма'
                      )}
                      aria-label={`${done() ? 'Задача создана' : 'В задачу'}: письмо «${mail.title}»`}
                    >
                      <SiteIcon name="task" size={13} />
                      {done() ? 'Задача создана' : 'В задачу'}
                    </button>
                  </div>
                </Fold>
              </li>
            );
          }}
        </For>
      </ul>
      <p class="rs-note">
        <SiteIcon name="mail" size={13} />
        Outlook, Яндекс, Proton и адрес <b>имя@rox.one</b>
        <span class="rx-soon">Скоро</span>
      </p>
    </div>
  );
}
