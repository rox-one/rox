import { createSignal, For, type JSX } from 'solid-js';
import type { SiteIconName } from '../../core/site-links';
import { SiteIcon } from '../SiteIcon';
import { type FileKind, FilePicture } from './FilePicture';
import { hint } from './hint';
import { AgentAvatar, Avatar, type Person, Tick } from './parts';

/** What a channel holds besides the talk. Each opens beside it. */
export const TOOLS = [
  { id: 'tasks', icon: 'task', title: 'Задачи', note: '6 из 8' },
  { id: 'call', icon: 'call', title: 'Созвон', note: 'идёт' },
  { id: 'files', icon: 'drive', title: 'Файлы', note: '12' },
  { id: 'review', icon: 'review', title: 'GitHub', note: '2' },
  { id: 'routine', icon: 'routine', title: 'Автоматизации', note: '3' },
] as const satisfies readonly {
  id: string;
  icon: SiteIconName;
  title: string;
  note: string;
}[];
export type ToolId = (typeof TOOLS)[number]['id'];

const TASKS: readonly { title: string; who: Person | 'agent' }[] = [
  { title: 'Страница запуска', who: 'agent' },
  { title: 'Письмо клиентам', who: 'mark' },
  { title: 'Второй снимок', who: 'lena' },
  { title: 'Цены на год', who: 'oleg' },
];

function Tasks() {
  const [done, setDone] = createSignal<readonly string[]>([
    TASKS[0]!.title,
    TASKS[1]!.title,
  ]);
  return (
    <>
      <span class="rs-gauge" data-tone="green">
        <i style={{ transform: `scaleX(${(done().length + 4) / 8})` }} />
      </span>
      <For each={TASKS}>
        {(task) => {
          const isDone = () => done().includes(task.title);
          return (
            <button
              type="button"
              class="rs-tool-row"
              aria-pressed={isDone()}
              onClick={() =>
                setDone((all) =>
                  isDone()
                    ? all.filter((item) => item !== task.title)
                    : [...all, task.title]
                )
              }
              ref={hint(() => ({
                icon: 'task',
                title: task.title,
                note: isDone() ? 'Готово' : 'Нажмите, чтобы закрыть',
              }))}
            >
              <span class="rs-check">
                <Tick on={isDone()} />
              </span>
              <span>{task.title}</span>
              {task.who === 'agent' ? (
                <AgentAvatar />
              ) : (
                <Avatar person={task.who} />
              )}
            </button>
          );
        }}
      </For>
    </>
  );
}

const CALLERS: readonly (Person | 'agent')[] = [
  'lena',
  'mark',
  'oleg',
  'agent',
];
function Call() {
  const [isIn, setIsIn] = createSignal(false);
  return (
    <>
      <div class="rs-tool-call">
        <For each={CALLERS}>
          {(who) => (
            <span>
              {who === 'agent' ? <AgentAvatar /> : <Avatar person={who} />}
            </span>
          )}
        </For>
      </div>
      <p>
        Говорит Лена <small>12:40</small>
      </p>
      <button
        type="button"
        class="rs-tool-main"
        aria-pressed={isIn()}
        onClick={() => setIsIn((now) => !now)}
        ref={hint('Войти в созвон прямо из канала')}
      >
        {isIn() ? 'Вы в созвоне' : 'Присоединиться'}
      </button>
    </>
  );
}

const FILES: readonly { title: string; kind: FileKind }[] = [
  { title: 'Обложка.png', kind: 'image' },
  { title: 'План.docx', kind: 'text' },
  { title: 'Бюджет.xlsx', kind: 'sheet' },
  { title: 'Договор.pdf', kind: 'pdf' },
];
const Files = () => (
  <div class="rs-tool-files">
    <For each={FILES}>
      {(file) => (
        <span
          ref={hint({
            icon: 'drive',
            title: file.title,
            note: 'Файл канала, лежит и на диске',
          })}
        >
          <FilePicture kind={file.kind} />
          <small>{file.title}</small>
        </span>
      )}
    </For>
  </div>
);

const Rows = (props: {
  icon: SiteIconName;
  rows: readonly (readonly [string, string, string, string])[];
}) => (
  <For each={props.rows}>
    {([title, note, tone, tag]) => (
      <div
        class="rs-tool-row"
        ref={hint({ icon: props.icon, title, note: `${note}, ${tag}` })}
      >
        <SiteIcon name={props.icon} size={14} />
        <span>
          {title}
          <small>{note}</small>
        </span>
        <span class="rs-tag" data-tone={tone}>
          {tag}
        </span>
      </div>
    )}
  </For>
);

const PANELS: Record<ToolId, () => JSX.Element> = {
  tasks: () => <Tasks />,
  call: () => <Call />,
  files: () => <Files />,
  review: () => (
    <Rows
      icon="review"
      rows={[
        ['Новая страница запуска', '№ 214, автор: агент', 'green', 'проверен'],
        ['Кнопка «Начать»', '№ 215, автор: Марк', 'orange', 'на проверке'],
        ['Цены на год', '№ 209, автор: Олег', 'violet', 'в основной ветке'],
      ]}
    />
  ),
  routine: () => (
    <Rows
      icon="routine"
      rows={[
        ['Утренняя сводка', 'по будням в 9:00', 'green', 'включён'],
        ['Новый клиент', 'по письму с сайта', 'green', 'включён'],
        ['Итоги недели', 'в пятницу в 17:00', 'gray', 'на паузе'],
      ]}
    />
  ),
};
export const ToolPanel = (props: { id: ToolId }) => (
  <div class="rs-tool">{PANELS[props.id]()}</div>
);

export type WidgetId = 'poll' | 'progress' | 'sales' | 'sign';

const DAYS = [
  ['Вторник', 1],
  ['Среда', 2],
  ['Четверг', 4],
] as const;
function Poll() {
  const [mine, setMine] = createSignal<number>();
  const total = () => 7 + (mine() === undefined ? 0 : 1);
  return (
    <div class="rs-widget rs-widget-poll">
      <p>
        <b>Когда публикуем?</b>
        <small>опрос, голосов: {total()}</small>
      </p>
      <For each={DAYS}>
        {([day, votes], index) => {
          const share = () =>
            Math.round(((votes + Number(mine() === index())) / total()) * 100);
          return (
            <button
              type="button"
              aria-pressed={mine() === index()}
              style={{ '--share': `${share()}%` }}
              onClick={() =>
                setMine((now) => (now === index() ? undefined : index()))
              }
              ref={hint(() => ({
                title: day,
                note:
                  mine() === index()
                    ? 'Ваш голос здесь'
                    : 'Нажмите и голосуйте',
              }))}
            >
              {day}
              <small>{share()} %</small>
            </button>
          );
        }}
      </For>
    </div>
  );
}

const SALES = [38, 52, 47, 68, 84, 100];
const Sales = () => (
  <div
    class="rs-widget rs-widget-sales"
    ref={hint({
      icon: 'plugin',
      title: 'Виджет «Продажи»',
      note: 'Плагин канала, обновляется каждый час',
    })}
  >
    <p>
      <small>Продажи за месяц</small>
      <b>4,8 млн ₽</b>
      <span class="rs-tag" data-tone="green">
        + 18 %
      </span>
    </p>
    <div>
      <For each={SALES}>
        {(height) => <i style={{ height: `${height}%` }} />}
      </For>
    </div>
  </div>
);

const Progress = () => (
  <div
    class="rs-widget rs-widget-progress"
    ref={hint({
      icon: 'task',
      title: 'Запуск, 14 января',
      note: 'Виджет задач канала, осталось две',
    })}
  >
    <p>
      <SiteIcon name="task" size={14} />
      <b>Запуск, 14 января</b>
      <small>6 из 8</small>
    </p>
    <span class="rs-gauge" data-tone="green">
      <i style={{ transform: 'scaleX(0.75)' }} />
    </span>
  </div>
);

function Sign() {
  const [isSigned, setIsSigned] = createSignal(false);
  return (
    <div class="rs-widget rs-widget-sign">
      <p>
        <SiteIcon name="doc" size={14} />
        <b>Договор, версия 3</b>
        <small>{isSigned() ? 'подписан' : 'ждёт вас'}</small>
      </p>
      <button
        type="button"
        class="rs-tool-main"
        aria-pressed={isSigned()}
        onClick={() => setIsSigned((now) => !now)}
        ref={hint('Подписать, не выходя из канала')}
      >
        {isSigned() ? 'Подписано' : 'Подписать'}
      </button>
    </div>
  );
}

const WIDGETS: Record<WidgetId, () => JSX.Element> = {
  poll: () => <Poll />,
  progress: Progress,
  sales: Sales,
  sign: () => <Sign />,
};
/** A small working thing inside a message. */
export const Widget = (props: { id: WidgetId }) => <>{WIDGETS[props.id]()}</>;
