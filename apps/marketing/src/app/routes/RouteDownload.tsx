import { createSignal, For, type JSX, onMount, Show } from 'solid-js';
import { ClosingCall } from '../../features/marketing/components/ClosingCall';
import { InstallerNeeds } from '../../features/marketing/components/DownloadButton';
import { Page, PageHero } from '../../features/marketing/components/PageParts';
import { RoxAppIcon } from '../../features/marketing/components/RoxAppIcon';
import { OPEN } from '../../features/marketing/core/availability';
import {
  DESKTOP_DOWNLOAD_URLS,
  DESKTOP_PLATFORM_DETAILS,
  DESKTOP_RELEASE_URL,
  type DesktopPlatform,
  type InstallerFile,
  installerFile,
  PHONE_STORE_URLS,
  type PhonePlatform,
  publishedInstallers,
  takeAskedInstaller,
  visitorInstaller,
} from '../../features/marketing/core/desktopDownloads';
import type { Tone } from '../../features/marketing/core/tones';
import { analytics } from '../utils/utilAnalytic';
import { setPageSeo } from '../utils/utilSeo';
import { DevicesScene } from './DevicesScene';
import { OlderAppWarning } from './OlderAppWarning';
import './RouteDownload.css';

type Drawn = {
  tone: Tone;
  /** The lines of its picture, on a sheet of 96 by 64. */
  lines: readonly string[];
};

const DRAWINGS: Record<DesktopPlatform | PhonePlatform, Drawn> = {
  macos: {
    tone: 'mail',
    lines: [
      'M20 48V14a5 5 0 0 1 5-5h46a5 5 0 0 1 5 5v34',
      'M8 48h80l-4 7H12z',
      'M42 9h12v4H42z',
    ],
  },
  windows: {
    tone: 'task',
    lines: [
      'M17 6h62a5 5 0 0 1 5 5v32a5 5 0 0 1-5 5H17a5 5 0 0 1-5-5V11a5 5 0 0 1 5-5z',
      'M48 48v10M34 58h28',
      'M37 17h22v20H37zM48 17v20M37 27h22',
    ],
  },
  linux: {
    tone: 'call',
    lines: [
      'M17 8h62a5 5 0 0 1 5 5v38a5 5 0 0 1-5 5H17a5 5 0 0 1-5-5V13a5 5 0 0 1 5-5z',
      'M26 24l9 8-9 8',
      'M42 41h17',
    ],
  },
  ios: {
    tone: 'doc',
    lines: [
      'M39 4h18a7 7 0 0 1 7 7v42a7 7 0 0 1-7 7H39a7 7 0 0 1-7-7V11a7 7 0 0 1 7-7z',
      'M43 10h10',
      'M41 32l5 5 9-10',
    ],
  },
  android: {
    tone: 'task',
    lines: [
      'M37 4h22a4 4 0 0 1 4 4v48a4 4 0 0 1-4 4H37a4 4 0 0 1-4-4V8a4 4 0 0 1 4-4z',
      'M48 9.9v.2',
      'M42 26h12M42 34h12M42 42h7',
    ],
  },
};

/** The apps are not signed, so both systems stop the first start. */
const OPENING: Partial<
  Record<
    DesktopPlatform,
    { why: string; steps: (file: InstallerFile) => readonly string[] }
  >
> = {
  macos: {
    why: 'Приложение пока без подписи Apple, поэтому первый запуск macOS остановит.',
    steps: (file) => [
      file.kind === 'dmg'
        ? 'Откройте dmg и перетащите Rox в папку «Программы».'
        : 'Распакуйте архив и перенесите Rox в папку «Программы».',
      'Откройте Rox. Когда macOS откажет, закройте сообщение.',
      'Откройте «Системные настройки», затем «Конфиденциальность и безопасность», и нажмите «Всё равно открыть» рядом с Rox.',
    ],
  },
  windows: {
    why: 'Установщик пока без подписи, поэтому Windows может показать предупреждение. На настоящем компьютере с Windows эту версию ещё не проверяли.',
    steps: () => [
      'Откройте скачанный файл.',
      'Если Windows покажет предупреждение, нажмите «Подробнее», затем «Выполнить в любом случае».',
      'Пройдите шаги установщика. Если в системе нет Microsoft WebView2, он скачается из интернета.',
    ],
  },
};

const PHONES: readonly { id: PhonePlatform; name: string; store: string }[] = [
  { id: 'ios', name: 'iPhone', store: 'App Store' },
  { id: 'android', name: 'Android', store: 'Google Play' },
];

/** How a list of systems reads in a sentence: «Mac и Windows». */
const listed = (names: string[]) =>
  new Intl.ListFormat('ru', { type: 'conjunction' }).format(names);

const labelled = (platforms: readonly DesktopPlatform[]) =>
  listed(platforms.map((name) => DESKTOP_PLATFORM_DETAILS[name].label));

export function RouteDownload() {
  const installers = publishedInstallers();
  const systems = labelled(installers);
  const asked = takeAskedInstaller();
  const [started, setStarted] = createSignal(false);
  onMount(() => {
    if (!asked) return;
    setStarted(true);
    trackDownload(asked);
    // The site answers with a file, so the page stays open.
    window.location.assign(DESKTOP_DOWNLOAD_URLS[asked]);
  });
  setPageSeo({
    title: systems
      ? 'Скачать Rox'
      : 'Rox в браузере: ничего не нужно устанавливать',
    description: systems
      ? `Приложение Rox для ${systems}. На любом другом устройстве Rox работает в браузере.`
      : 'Rox работает в браузере на компьютере и телефоне. Приложения для Mac, Windows, Linux, iPhone и Android появятся позже.',
    path: '/download',
    lang: 'ru',
  });
  return (
    <Page tone="mail">
      <Show
        when={installers.length}
        fallback={
          <PageHero
            icon={<RoxAppIcon size={64} />}
            heading="Rox уже в браузере"
            lead="Устанавливать ничего не нужно: войдите и работайте с компьютера или телефона."
          >
            <OpenInBrowser>Открыть Rox</OpenInBrowser>
          </PageHero>
        }
      >
        <PageHero
          icon={<RoxAppIcon size={64} />}
          heading="Скачайте Rox"
          lead={`Приложение для ${systems}. На любом другом устройстве Rox работает в браузере.`}
        >
          <HeroDownloads installers={installers} started={started()} />
        </PageHero>
        <OlderAppWarning />
        <Installers installers={installers} />
      </Show>
      <PlannedApps installers={installers} />
      <div class="rx-section rx-devices">
        <div class="rx-tile rx-stage rx-stage--wide">
          <DevicesScene />
        </div>
      </div>
      <ClosingCall plans />
    </Page>
  );
}

/**
 * The file for the visitor's own computer, with the browser as the other way.
 * The page as it is built offers every file; once it knows the visitor, a
 * device without a file of its own gets only the browser.
 */
function HeroDownloads(props: {
  installers: readonly DesktopPlatform[];
  /** The homepage button has already started the file. */
  started: boolean;
}) {
  const [offered, setOffered] = createSignal(props.installers);
  onMount(() => {
    const visitor = visitorInstaller(props.installers);
    setOffered(visitor ? [visitor] : []);
  });
  return (
    <>
      <For each={offered()}>
        {(platform) => (
          <InstallerLink platform={platform} big>
            Скачать для {DESKTOP_PLATFORM_DETAILS[platform].visitor}
          </InstallerLink>
        )}
      </For>
      <OpenInBrowser line={offered().length > 0}>
        Открыть в браузере
      </OpenInBrowser>
      <Show when={offered().length === 1}>
        <InstallerNeeds platform={offered()[0]!} />
      </Show>
      {/* Here before its text, so a screen reader announces it. */}
      <small class="rx-needs" role="status">
        <Show when={props.started}>
          Загрузка началась. Если файла нет, нажмите кнопку ещё раз.
        </Show>
      </small>
    </>
  );
}

function Drawing(props: { of: DesktopPlatform | PhonePlatform }) {
  return (
    <svg
      class="rx-lines"
      viewBox="0 0 96 64"
      width="96"
      height="64"
      aria-hidden="true"
    >
      <For each={DRAWINGS[props.of].lines}>
        {(line, index) => (
          <path d={line} pathLength="1" style={{ '--i': index() }} />
        )}
      </For>
    </svg>
  );
}

/** A card for every published file: what it needs and how to open it. */
function Installers(props: { installers: readonly DesktopPlatform[] }) {
  return (
    <section class="rx-section rx-installers" aria-labelledby="installers">
      <h2 id="installers" class="rx-sr-only">
        Приложения для компьютера
      </h2>
      <ul>
        <For each={props.installers}>
          {(platform) => {
            const { label, requirement } = DESKTOP_PLATFORM_DETAILS[platform];
            const file = installerFile(platform);
            const opening = OPENING[platform];
            return (
              <li class="rx-card" data-tone={DRAWINGS[platform].tone} data-rise>
                <Drawing of={platform} />
                <h3>{label}</h3>
                <Show when={requirement}>{(req) => <p>{req()}</p>}</Show>
                <div class="rx-installer-file rx-computer-only">
                  <InstallerLink platform={platform}>
                    Скачать {file.kind}
                    <span class="rx-sr-only"> для {label}</span>
                  </InstallerLink>
                  <Show when={file.version}>
                    <small>Предварительная версия {file.version}</small>
                  </Show>
                </div>
                <p class="rx-phone-only">
                  Откройте эту страницу на компьютере, чтобы скачать.
                </p>
                <Show when={opening}>
                  {(opening) => (
                    <div class="rx-opening rx-computer-only">
                      <h4>Как открыть</h4>
                      <p>{opening().why}</p>
                      <ol>
                        <For each={opening().steps(file)}>
                          {(step) => <li>{step}</li>}
                        </For>
                      </ol>
                    </div>
                  )}
                </Show>
              </li>
            );
          }}
        </For>
      </ul>
      <p class="rx-installers-note rx-computer-only">
        Приложение само не обновляется: новую версию скачайте на этой странице.{' '}
        <a href={DESKTOP_RELEASE_URL} target="_blank" rel="noreferrer">
          Все версии
        </a>
      </p>
    </section>
  );
}

/** What has no file yet. */
function PlannedApps(props: { installers: readonly DesktopPlatform[] }) {
  const computers = (['macos', 'windows', 'linux'] as const)
    .filter((name) => !props.installers.includes(name))
    .map((id) => ({
      id,
      name: DESKTOP_PLATFORM_DETAILS[id].label,
      detail: DESKTOP_PLATFORM_DETAILS[id].requirement,
      store: undefined,
    }));
  const phones = PHONES.map(({ id, name, store }) => ({
    id,
    name,
    detail: store,
    store: OPEN.phoneApps.includes(id) ? PHONE_STORE_URLS[id] : undefined,
  }));
  return (
    <section class="rx-section rx-planned" aria-labelledby="planned">
      <h2 id="planned" class="rx-sr-only">
        Другие устройства
      </h2>
      <ul class="rx-apps">
        <For each={[...computers, ...phones]}>
          {(app) => (
            <li class="rx-card" data-tone={DRAWINGS[app.id].tone} data-rise>
              <Drawing of={app.id} />
              <strong>{app.name}</strong>
              <small>{app.detail}</small>
              <Show
                when={app.store}
                fallback={<span class="rx-soon">Скоро</span>}
              >
                {(store) => (
                  <a class="rx-button rx-button-line" href={store()}>
                    Скачать<span class="rx-sr-only"> для {app.name}</span>
                  </a>
                )}
              </Show>
            </li>
          )}
        </For>
      </ul>
    </section>
  );
}

function OpenInBrowser(props: { line?: boolean; children: JSX.Element }) {
  return (
    <a
      class="rx-button rx-button-big"
      classList={{ 'rx-button-line': props.line }}
      href="/app"
      target="_self"
    >
      {props.children}
    </a>
  );
}

const trackDownload = (platform: DesktopPlatform) =>
  analytics.trackPosthog('desktop_download_clicked', {
    platform,
    source: 'marketing',
  });

/** A tracked link to an installer. */
function InstallerLink(props: {
  platform: DesktopPlatform;
  big?: boolean;
  children: JSX.Element;
}) {
  return (
    <a
      class="rx-button rx-computer-only"
      classList={{ 'rx-button-big': props.big }}
      href={DESKTOP_DOWNLOAD_URLS[props.platform]}
      // A full request, so the site redirects it to the file.
      target="_self"
      onClick={() => trackDownload(props.platform)}
    >
      {props.children}
    </a>
  );
}
