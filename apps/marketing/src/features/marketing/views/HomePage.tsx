import Check from '@icon/system/regular/check.svg';
import Copy from '@icon/system/regular/clipboard.svg';
import {
  createSignal,
  For,
  type JSX,
  onCleanup,
  onMount,
  Show,
} from 'solid-js';
import { setPageSeo } from '../../../app/utils/utilSeo';
import { ClosingCall } from '../components/ClosingCall';
import { DownloadButton } from '../components/DownloadButton';
import { animateHome } from '../components/home/animateHome';
import { LinkedObjects } from '../components/home/LinkedObjects';
import { ModelCards } from '../components/home/ModelCards';
import { StatsStrip } from '../components/home/StatsStrip';
import { ModuleTile } from '../components/ModuleTile';
import { PageHeading, Words } from '../components/PageHeading';
import { RoxAppIcon } from '../components/RoxAppIcon';
import { SignupButton } from '../components/SignupButton';
import { SiteIcon } from '../components/SiteIcon';
import { OPEN } from '../core/availability';
import { MODULES } from '../core/modules';
import {
  API_GUIDE_PATH,
  GITHUB_URL,
  HAS_APPS,
  type SiteIconName,
} from '../core/site-links';
import { followPointer } from '../primitives/followPointer';
import './page.css';
import './home-page.css';

const POINTS: readonly {
  icon: SiteIconName;
  title: string;
  text: string;
}[] = [
  {
    icon: 'link',
    title: 'Всё связано через @',
    text: 'Введите @ и выберите задачу, письмо или запись CRM.',
  },
  {
    icon: 'lock',
    title: 'Ссылка сразу открывается',
    text: 'Отправьте документ в канал, и у его участников сразу будет доступ.',
  },
  {
    icon: 'search',
    title: 'Один поиск на всё',
    text: 'Письма, файлы, задачи и звонки ищутся в одной строке. Чужое в ответ не попадёт.',
  },
];

const Key = (props: { children: JSX.Element }) => (
  <span class="rx-code-key">{props.children}</span>
);
const Text = (props: { children: JSX.Element }) => (
  <span class="rx-code-text">{props.children}</span>
);
const Note = (props: { children: JSX.Element }) => (
  <span class="rx-code-note">{props.children}</span>
);

const SAMPLES: readonly { title: string; code: () => JSX.Element }[] = [
  {
    title: 'SDK',
    code: () => (
      <>
        <Key>import</Key>
        {' { Rox } '}
        <Key>from</Key> <Text>'@rox-one/sdk'</Text>
        {';\n\n'}
        <Note>{'// ключ берётся из ROX_API_KEY'}</Note>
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
      </>
    ),
  },
  {
    title: 'API',
    code: () => (
      <>
        <Note># Rox R1 Max</Note>
        {'\n'}
        <Key>curl</Key> <Text>https://api.rox.one/v1/chat/completions</Text>
        {' \\\n  -H '}
        <Text>"Authorization: Bearer $ROX_MODEL_KEY"</Text>
        {' \\\n  -H '}
        <Text>"Content-Type: application/json"</Text>
        {" \\\n  -d '{\n    "}
        <Text>"model"</Text>
        {': '}
        <Text>"rox/rox-r1-max"</Text>
        {',\n    '}
        <Text>"messages"</Text>
        {': [{ '}
        <Text>"role"</Text>
        {': '}
        <Text>"user"</Text>
        {',\n      '}
        <Text>"content"</Text>
        {': '}
        <Text>"Привет!"</Text>
        {" }]\n  }'"}
      </>
    ),
  },
  ...(OPEN.mcp
    ? [
        {
          title: 'MCP',
          code: () => (
            <>
              <Note># Claude Code</Note>
              {'\nclaude mcp add \\\n  --transport http rox \\\n  '}
              <Text>https://app.rox.one/mcp</Text>
              {'\n\n'}
              <Note># Codex CLI</Note>
              {'\ncodex mcp add rox \\\n  --url '}
              <Text>https://app.rox.one/mcp</Text>
            </>
          ),
        },
      ]
    : []),
];

function CodePanel() {
  const [tab, setTab] = createSignal('SDK');
  const [copied, setCopied] = createSignal(false);
  let samples!: HTMLDivElement;
  let rest: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(rest));
  const copy = async () => {
    const shown = samples.querySelector('[data-shown="true"]')?.textContent;
    try {
      await navigator.clipboard.writeText(shown ?? '');
    } catch {
      // The browser refused; the text can still be selected by hand.
      return;
    }
    setCopied(true);
    clearTimeout(rest);
    rest = setTimeout(() => setCopied(false), 1800);
  };
  return (
    <div class="rx-code">
      <fieldset class="rx-code-tabs">
        <legend class="rx-sr-only">Пример кода</legend>
        <For each={SAMPLES}>
          {({ title }) => (
            <button
              type="button"
              aria-pressed={tab() === title}
              onClick={() => setTab(title)}
            >
              {title}
            </button>
          )}
        </For>
        <button
          type="button"
          class="rx-code-copy"
          data-done={copied()}
          aria-label={copied() ? 'Скопировано' : 'Скопировать код'}
          onClick={copy}
        >
          <Show
            when={copied()}
            fallback={<Copy width="16" height="16" aria-hidden="true" />}
          >
            <Check width="16" height="16" aria-hidden="true" />
          </Show>
        </button>
      </fieldset>
      {/* The samples take the same grid cell, so switching never moves the page. */}
      <div ref={samples} class="rx-code-samples">
        <For each={SAMPLES}>
          {({ title, code }) => (
            <pre data-shown={tab() === title}>
              <code>{code()}</code>
            </pre>
          )}
        </For>
      </div>
    </div>
  );
}

const HEADING = 'Универсальное пространство для тебя, агентов и твоей команды';

/** The home page of the website. It is static, so it paints from the HTML. */
export function HomePage() {
  setPageSeo({
    title: 'Rox: пространство для тебя, агентов и твоей команды',
    description:
      'Почта, чаты, задачи, документы, звонки и CRM в одном приложении. Агенты работают там же, где и команда. Исходный код открыт.',
    path: '/',
    lang: 'ru',
  });
  let page!: HTMLElement;
  onMount(() => {
    followPointer(page);
    onCleanup(animateHome(page));
  });
  return (
    <main ref={page} class="rx rx-page rx-home" lang="ru">
      <section class="rx-section rx-hero">
        <span class="rx-hero-icon">
          <RoxAppIcon size={58} first />
        </span>
        <PageHeading text={HEADING} />
        <p>
          Почта, чаты, звонки, задачи и документы в одном приложении. Агенты
          работают там же, где и команда.
        </p>
        <div class="rx-home-actions">
          <SignupButton event="hero" big />
          <Show when={HAS_APPS}>
            <DownloadButton />
          </Show>
        </div>
      </section>

      <section class="rx-section" aria-label="Rox в цифрах">
        <StatsStrip />
      </section>

      <section
        class="rx-section rx-chapter rx-chapter-lead"
        aria-labelledby="rx-models"
      >
        <h2 id="rx-models">
          <Words text="Модели Rox" />{' '}
          <span class="rx-quiet">
            <Words text="для работы и для безопасности" />
          </span>
        </h2>
        <ModelCards />
      </section>

      <section class="rx-section" aria-labelledby="rx-inside">
        <h2 id="rx-inside" class="rx-inside">
          <Words text="Всё работает вместе" />
        </h2>
        <div class="rx-bento">
          <For each={MODULES}>{(module) => <ModuleTile module={module} />}</For>
        </div>
      </section>

      <section class="rx-section rx-chapter" aria-labelledby="rx-linked">
        <h2 id="rx-linked">
          <Words text="Письмо, задача, звонок и документ" />{' '}
          <span class="rx-quiet">
            <Words text="знают друг о друге" />
          </span>
        </h2>
        <div class="rx-bento">
          <LinkedObjects />
          <div class="rx-points">
            <For each={POINTS}>
              {(point) => (
                <div class="rx-point">
                  <SiteIcon name={point.icon} size={18} />
                  <h3>{point.title}</h3>
                  <p>{point.text}</p>
                </div>
              )}
            </For>
          </div>
        </div>
      </section>

      <section class="rx-section rx-chapter" aria-labelledby="rx-open">
        <h2 id="rx-open">
          <Words text="Код открыт." />{' '}
          <span class="rx-quiet">
            <Words text="Делайте на нём своё" />
          </span>
        </h2>
        <div class="rx-bento">
          <div class="rx-dev">
            <p>
              Rox распространяется по лицензии{' '}
              <span class="rx-whole">AGPL-3.0</span>. Пишите свои приложения на
              TypeScript SDK
              {OPEN.mcp || OPEN.roxd
                ? ', вызывайте модели через API и подключайте своих агентов.'
                : ' и вызывайте модели через API.'}
            </p>
            <div class="rx-dev-actions">
              <a class="rx-button" href="/sdk">
                Rox SDK
              </a>
              <a class="rx-button rx-button-line" href={API_GUIDE_PATH}>
                Rox API
              </a>
              <a
                class="rx-button rx-button-line"
                href={GITHUB_URL}
                target="_blank"
                rel="noopener noreferrer"
              >
                GitHub
              </a>
            </div>
          </div>
          <CodePanel />
        </div>
      </section>

      <ClosingCall />
    </main>
  );
}
