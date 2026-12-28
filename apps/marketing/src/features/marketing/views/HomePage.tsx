import Pause from '@icon/system/regular/pause.svg';
import Play from '@icon/system/regular/play.svg';
import { createSignal, For, type JSX, onMount, Show } from 'solid-js';
import { setPageSeo } from '../../../app/utils/utilSeo';
import { LinkedObjects } from '../components/home/LinkedObjects';
import { ModuleTile } from '../components/ModuleTile';
import { RoxAppIcon } from '../components/RoxAppIcon';
import { SignupButton } from '../components/SignupButton';
import { SiteIcon } from '../components/SiteIcon';
import { scenesMoving, setScenesMoving } from '../components/scenes/motion';
import { OPEN } from '../core/availability';
import { MODULES } from '../core/modules';
import { GITHUB_URL, type SiteIconName } from '../core/site-links';
import './home-page.css';

const POINTS: readonly {
  icon: SiteIconName;
  title: string;
  text: string;
}[] = [
  {
    icon: 'link',
    title: 'Упоминания связывают',
    text: 'Напишите @ и сошлитесь на задачу, письмо или запись CRM.',
  },
  {
    icon: 'lock',
    title: 'Доступ следует за ссылкой',
    text: 'Поделились в канале, и его участники смогут открыть.',
  },
  {
    icon: 'search',
    title: 'Один поиск на всё',
    text: 'Письма, файлы, задачи и звонки, к которым у вас есть доступ.',
  },
];

function CodePanel() {
  const [tab, setTab] = createSignal<'sdk' | 'mcp'>('sdk');
  const Key = (props: { children: JSX.Element }) => (
    <span class="rx-code-key">{props.children}</span>
  );
  const Text = (props: { children: JSX.Element }) => (
    <span class="rx-code-text">{props.children}</span>
  );
  const Note = (props: { children: JSX.Element }) => (
    <span class="rx-code-note">{props.children}</span>
  );
  return (
    <div class="rx-code">
      <Show when={OPEN.mcp}>
        <fieldset class="rx-code-tabs">
          <legend class="rx-sr-only">Пример кода</legend>
          <button
            type="button"
            aria-pressed={tab() === 'sdk'}
            onClick={() => setTab('sdk')}
          >
            SDK
          </button>
          <button
            type="button"
            aria-pressed={tab() === 'mcp'}
            onClick={() => setTab('mcp')}
          >
            MCP
          </button>
        </fieldset>
      </Show>
      {/* Both samples take the same grid cell, so switching never moves the page. */}
      <div class="rx-code-samples">
        <pre data-shown={tab() === 'sdk'}>
          <code>
            <Key>import</Key>
            {' { Rox } '}
            <Key>from</Key> <Text>'@rox-one/sdk'</Text>
            {';\n\n'}
            <Note>// ключ берётся из ROX_API_KEY</Note>
            {'\n'}
            <Key>const</Key>
            {' rox = '}
            <Key>new</Key>
            {' Rox({});\n\n'}
            <Key>for await</Key>
            {' ('}
            <Key>const</Key>
            {' hit '}
            <Key>of</Key>
            {'\n  rox.documents.search('}
            <Text>'договор'</Text>
            {')) {\n  console.log(hit);\n}'}
          </code>
        </pre>
        <Show when={OPEN.mcp}>
          <pre data-shown={tab() === 'mcp'}>
            <code>
              <Note># Claude Code</Note>
              {'\nclaude mcp add \\\n  --transport http rox \\\n  '}
              <Text>https://mcp-server.rox.one/mcp</Text>
              {'\n\n'}
              <Note># Codex CLI</Note>
              {'\ncodex mcp add rox \\\n  --url '}
              <Text>https://mcp-server.rox.one/mcp</Text>
            </code>
          </pre>
        </Show>
      </div>
    </div>
  );
}

const HEADING = 'Одно рабочее место для людей и агентов';

/** Chips around the app icon: offset from it, tilt, and how far the pointer
    moves them. */
const ORBIT: readonly {
  icon: SiteIconName;
  x: number;
  y: number;
  turn: number;
  depth: number;
}[] = [
  { icon: 'mail', x: -430, y: 34, turn: -8, depth: 14 },
  { icon: 'chat', x: -300, y: -26, turn: 6, depth: 22 },
  { icon: 'task', x: -548, y: 176, turn: 9, depth: 26 },
  { icon: 'doc', x: -172, y: 14, turn: -5, depth: 10 },
  { icon: 'call', x: 176, y: 10, turn: 7, depth: 12 },
  { icon: 'calendar', x: 306, y: -30, turn: -7, depth: 24 },
  { icon: 'crm', x: 434, y: 40, turn: 8, depth: 16 },
  { icon: 'routine', x: 552, y: 170, turn: -9, depth: 28 },
];

/** Tells the styles where the pointer is, for the chips and the light on a
    card. One listener serves the whole page. */
function followPointer(page: HTMLElement) {
  if (!window.matchMedia('(hover: hover)').matches) return;
  page.addEventListener(
    'pointermove',
    (event) => {
      if (!(event.target instanceof Element)) return;
      const area = event.target.closest<HTMLElement>('.rx-hero, .rx-tile');
      if (!area) return;
      const box = area.getBoundingClientRect();
      const [x, y] = [event.clientX - box.left, event.clientY - box.top];
      if (area.matches('.rx-tile')) {
        area.style.setProperty('--mx', `${x}px`);
        area.style.setProperty('--my', `${y}px`);
      } else {
        area.style.setProperty('--px', (x / box.width - 0.5).toFixed(3));
        area.style.setProperty('--py', (y / box.height - 0.5).toFixed(3));
      }
    },
    { passive: true }
  );
}

/** The home page of the website. It is static, so it paints from the HTML. */
export function HomePage() {
  setPageSeo({
    title: 'Rox: одно рабочее место для людей и агентов',
    description:
      'Почта, чаты, задачи, документы, звонки и CRM связаны между собой. Агенты видят тот же контекст, что и команда. Исходный код открыт.',
    path: '/',
    lang: 'ru',
  });
  let page!: HTMLElement;
  onMount(() => followPointer(page));
  return (
    <main ref={page} class="rx rx-home" lang="ru" data-still={!scenesMoving()}>
      <section class="rx-section rx-hero">
        <span class="rx-hero-icon">
          <RoxAppIcon size={88} />
        </span>
        <For each={ORBIT}>
          {(chip, index) => (
            <span
              class="rx-orbit"
              aria-hidden="true"
              style={{ '--d': chip.depth }}
            >
              <span
                style={{
                  '--i': index(),
                  '--x': `${chip.x}px`,
                  '--y': `${chip.y}px`,
                  '--turn': `${chip.turn}deg`,
                }}
              >
                <SiteIcon name={chip.icon} size={18} />
              </span>
            </span>
          )}
        </For>
        <h1>
          <For each={HEADING.split(' ')}>
            {(word, index) => (
              <>
                {index() > 0 && ' '}
                <span class="rx-word" style={{ '--i': index() }}>
                  {word}
                </span>
              </>
            )}
          </For>
        </h1>
        <p>
          Почта, чаты, звонки, задачи и документы связаны между собой. Агенты
          работают в том же приложении, что и команда.
        </p>
        <SignupButton event="hero" big />
        <small>
          Есть бесплатный тариф. Работает в браузере
          <Show when={!OPEN.installers.length}>, приложение для Mac скоро</Show>
        </small>
      </section>

      <section class="rx-section" aria-labelledby="rx-inside">
        <div class="rx-inside">
          <h2 id="rx-inside">Всё работает вместе</h2>
          <button
            type="button"
            class="rx-pause"
            onClick={() => setScenesMoving(!scenesMoving())}
          >
            <Show
              when={scenesMoving()}
              fallback={<Play width="13" height="13" aria-hidden="true" />}
            >
              <Pause width="13" height="13" aria-hidden="true" />
            </Show>
            {scenesMoving() ? 'Остановить движение' : 'Включить движение'}
          </button>
        </div>
        <div class="rx-bento">
          <For each={MODULES}>{(module) => <ModuleTile module={module} />}</For>
        </div>
      </section>

      <section
        class="rx-section rx-graph rx-spaced"
        aria-labelledby="rx-linked"
      >
        <div class="rx-graph-text">
          <h2 id="rx-linked">
            Письмо, задача, звонок и документ знают друг о друге
          </h2>
          <For each={POINTS}>
            {(point) => (
              <div class="rx-point">
                <SiteIcon name={point.icon} />
                <div>
                  <h3>{point.title}</h3>
                  <p>{point.text}</p>
                </div>
              </div>
            )}
          </For>
        </div>
        <LinkedObjects />
      </section>

      <section class="rx-section" aria-labelledby="rx-open">
        <div class="rx-dev">
          <div class="rx-dev-text">
            <h2 id="rx-open">Код открыт. Стройте на нём</h2>
            <p>
              Rox распространяется по лицензии AGPL-3.0.{' '}
              {OPEN.mcp
                ? 'Подключите своего агента по MCP или пишите на TypeScript SDK.'
                : 'Пишите свои сценарии и приложения на TypeScript SDK.'}
            </p>
            <div class="rx-dev-actions">
              <a
                class="rx-button rx-button-line"
                href={GITHUB_URL}
                target="_blank"
                rel="noopener noreferrer"
              >
                Открыть GitHub
              </a>
              <a class="rx-button rx-button-line" href="/sdk">
                Подробнее об SDK
              </a>
            </div>
          </div>
          <CodePanel />
        </div>
      </section>

      <section class="rx-section rx-end" aria-labelledby="rx-begin">
        <RoxAppIcon size={56} />
        <h2 id="rx-begin">Соберите работу в одном приложении</h2>
        <p>
          Начните один или позовите команду. <a href="/pricing">Тарифы</a>
        </p>
        <SignupButton event="closing" big />
      </section>
    </main>
  );
}
