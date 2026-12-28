import GmailLogo from '@assets/icons/logo-gmail.svg';
import OutlookLogo from '@assets/icons/logo-outlook.svg';
import { createSignal, For, Show } from 'solid-js';
import { SiteIcon } from '../SiteIcon';
import { createScene } from './createScene';
import { Fold, Pills } from './parts';

type Box = 'gmail' | 'outlook' | 'yandex';

function BoxMark(props: { box: Box }) {
  return (
    <span class="rs-box" data-box={props.box}>
      <Show
        when={props.box !== 'yandex'}
        fallback={<span aria-hidden="true">Я</span>}
      >
        <Show
          when={props.box === 'gmail'}
          fallback={<OutlookLogo width="12" height="12" aria-hidden="true" />}
        >
          <GmailLogo width="12" height="12" aria-hidden="true" />
        </Show>
      </Show>
    </span>
  );
}

const MAILS: readonly {
  box: Box;
  from: string;
  title: string;
  text: string;
  time: string;
  unread?: boolean;
}[] = [
  {
    box: 'outlook',
    from: 'Марк',
    title: 'Правки к договору',
    text: 'отметил два пункта, посмотрите',
    time: 'сейчас',
    unread: true,
  },
  {
    box: 'gmail',
    from: 'Анна',
    title: 'Созвон в 15:00',
    text: 'прислала ссылку и повестку',
    time: '9:42',
    unread: true,
  },
  {
    box: 'yandex',
    from: 'Лена',
    title: 'Счёт за декабрь',
    text: 'оплата до пятницы',
    time: '9:10',
  },
  {
    box: 'gmail',
    from: 'Олег',
    title: 'Материалы для сайта',
    text: 'фотографии и тексты в папке',
    time: '8:55',
  },
  {
    box: 'outlook',
    from: 'Анна',
    title: 'Итоги недели',
    text: 'коротко о трёх задачах',
    time: 'вчера',
  },
];

type Filter = 'all' | Box;
const FILTERS: readonly { id: Filter; title: string }[] = [
  { id: 'all', title: 'Все ящики' },
  { id: 'gmail', title: 'Gmail' },
  { id: 'outlook', title: 'Outlook' },
  { id: 'yandex', title: 'Яндекс' },
];
/** Before the new letter, with it, then one box after another. */
const STEPS: readonly Filter[] = ['all', 'all', 'gmail', 'outlook', 'yandex'];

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
                  <div class="rs-mail-row" data-unread={mail.unread}>
                    <BoxMark box={mail.box} />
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
        Proton и свой адрес <b>имя@rox.one</b>
        <span class="rx-soon">Скоро</span>
      </p>
    </div>
  );
}
