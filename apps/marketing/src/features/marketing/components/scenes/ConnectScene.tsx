import Google from '@icon/google-color.svg';
import GitHub from '@icon/mcp-github.svg';
import Linear from '@icon/mcp-linear.svg';
import Notion from '@icon/mcp-notion.svg';
import Slack from '@icon/mcp-slack.svg';
import Microsoft from '@icon/microsoft-color.svg';
import Mail from '@icon/system/regular/envelope.svg';
import Cursor from '@icon/wide-cursor-ide.svg';
import { type Component, createSignal, For, type JSX } from 'solid-js';
import { createScene } from './createScene';
import { hint } from './hint';

type Service = {
  id: string;
  icon: Component<JSX.SvgSVGAttributes<SVGSVGElement>>;
  title: string;
  text: string;
};

const SERVICES: readonly Service[] = [
  { id: 'gmail', icon: Google, title: 'Gmail', text: 'Письма и ответы' },
  {
    id: 'calendar',
    icon: Google,
    title: 'Google Календарь',
    text: 'Встречи и запись',
  },
];
/** Not connected in the app yet. Move a line up once it is. */
const SOON: readonly Service[] = [
  { id: 'github', icon: GitHub, title: 'GitHub', text: 'Код и проверки' },
  { id: 'cursor', icon: Cursor, title: 'Cursor', text: 'Агенты для кода' },
  {
    id: 'microsoft',
    icon: Microsoft,
    title: 'Microsoft 365',
    text: 'Почта и календарь',
  },
  { id: 'imap', icon: Mail, title: 'IMAP', text: 'Яндекс и другая почта' },
  { id: 'notion', icon: Notion, title: 'Notion', text: 'Перенос страниц' },
  { id: 'linear', icon: Linear, title: 'Linear', text: 'Перенос задач' },
  { id: 'slack', icon: Slack, title: 'Slack', text: 'Перенос каналов' },
];

function ServiceName(props: { service: Service }) {
  return (
    <>
      <span>
        {props.service.icon({ width: 20, height: 20, 'aria-hidden': 'true' })}
      </span>
      <p>
        <b>{props.service.title}</b>
        <small>{props.service.text}</small>
      </p>
    </>
  );
}

/** Services that connect one after another; each can be switched by hand. */
export function ConnectScene() {
  const scene = createScene({
    steps: SERVICES.length + 2,
    rest: SERVICES.length + 1,
    interval: 1100,
  });
  const [chosen, setChosen] = createSignal<Record<string, boolean>>({});
  const on = (id: string, place: number) =>
    chosen()[id] ?? scene.step() > place;
  return (
    <div class="rs-panel rs-connect" ref={scene.ref}>
      <For each={SERVICES}>
        {(service, place) => (
          <div
            data-on={on(service.id, place())}
            ref={hint(() => ({
              title: service.title,
              note: on(service.id, place()) ? 'Подключён' : 'Не подключён',
              rows: on(service.id, place())
                ? [
                    ['Что приходит', service.text.toLowerCase()],
                    ['Обновлено', 'минуту назад'],
                  ]
                : [['Что приходит', service.text.toLowerCase()]],
            }))}
          >
            <ServiceName service={service} />
            <button
              type="button"
              class="rs-switch"
              role="switch"
              aria-checked={on(service.id, place())}
              aria-label={`${service.title}: подключение`}
              onClick={() => {
                const next = !on(service.id, place());
                scene.take();
                setChosen((all) => ({ ...all, [service.id]: next }));
              }}
              ref={hint(() =>
                on(service.id, place())
                  ? `Отключить ${service.title}`
                  : `Подключить ${service.title}`
              )}
            >
              <i />
            </button>
          </div>
        )}
      </For>
      <For each={SOON}>
        {(service) => (
          <div
            ref={hint({
              title: service.title,
              note: 'Скоро, пока не подключается',
              rows: [['Что будет', service.text.toLowerCase()]],
            })}
          >
            <ServiceName service={service} />
            <span class="rx-soon">Скоро</span>
          </div>
        )}
      </For>
    </div>
  );
}
