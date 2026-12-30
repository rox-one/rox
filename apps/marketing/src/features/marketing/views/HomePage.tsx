import {
  createSignal,
  For,
  type JSX,
  onCleanup,
  onMount,
  Show,
} from 'solid-js';
import { setPageSeo } from '../../../app/utils/utilSeo';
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
      </>
    ),
  },
  {
    title: 'API',
    code: () => (
      <>
        <Note># бесплатная безлимитная модель и harness Rox</Note>
        {'\n'}
        <Key>curl</Key> <Text>https://api.rox.one/v1/chat/completions</Text>
        {' \\\n  -H '}
        <Text>"Authorization: Bearer $ROX_MODEL_KEY"</Text>
        {' \\\n  -H '}
        <Text>"Content-Type: application/json"</Text>
        {" \\\n  -d '{\n    "}
        <Text>"model"</Text>
        {': '}
        <Text>"rox/free"</Text>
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
      </fieldset>
      {/* The samples take the same grid cell, so switching never moves the page. */}
      <div class="rx-code-samples">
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
      'Почта, чаты, задачи, документы, звонки и CRM в одном приложении. Бесплатная безлимитная модель и агентский harness, снижающий затраты на ИИ на 70%+ при сохранении качества.',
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
          <RoxAppIcon size={58} />
        </span>
        <PageHeading text={HEADING} />
        <p>
          Почта, чаты, звонки, задачи и документы в одном приложении — с
          бесплатной безлимитной моделью и агентским harness, который снижает
          затраты на ИИ на 70%+ при сохранении качества.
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
          <Words text="Бесплатная безлимитная модель" />{' '}
          <span class="rx-quiet">
            <Words text="и harness, который режет затраты на 70%+" />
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
            <Words text="Стройте на нём" />
          </span>
        </h2>
        <div class="rx-bento">
          <div class="rx-dev">
            <p>
              Rox распространяется по лицензии AGPL-3.0. Пишите свои приложения
              на TypeScript SDK
              {OPEN.mcp || OPEN.roxd
                ? ', вызывайте модели через API и подключайте своих агентов.'
                : ' и вызывайте модели через API.'}
            </p>
            <div class="rx-dev-actions">
              <a class="rx-button rx-button-sdk" href="/sdk">
                Rox SDK
              </a>
              <a class="rx-button rx-button-api" href={API_GUIDE_PATH}>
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

      <section class="rx-section rx-closing" aria-labelledby="rx-begin">
        <div class="rx-end">
          <span class="rx-end-kicker">Rox Workspace</span>
          <h2 id="rx-begin">
            <Words text="Соберите работу" />{' '}
            <span class="rx-quiet">
              <Words text="в одном приложении" />
            </span>
          </h2>
          <p>Начните один или позовите команду.</p>
          <div class="rx-end-actions">
            <SignupButton event="closing" big />
            <a class="rx-button rx-button-big rx-button-line" href="/pricing">
              Тарифы и модели
            </a>
          </div>
          <ul class="rx-end-meta" aria-label="Включено на старте">
            <li>1 ТБ бесплатно</li>
            <li>Безлимитная модель 0 ₽</li>
            <li>AGPL-3.0</li>
          </ul>
        </div>
      </section>
    </main>
  );
}
