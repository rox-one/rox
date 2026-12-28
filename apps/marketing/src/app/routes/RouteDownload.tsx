import AppStoreQr from '@assets/mobile-qr/app-store.svg';
import PlayStoreQr from '@assets/mobile-qr/play-store.svg';
import { createSignal, For, type JSX, onMount, Show } from 'solid-js';
import { Dynamic } from 'solid-js/web';
import {
  Page,
  PageEnd,
  PageHero,
} from '../../features/marketing/components/PageParts';
import { RoxAppIcon } from '../../features/marketing/components/RoxAppIcon';
import { OPEN } from '../../features/marketing/core/availability';
import {
  DESKTOP_DOWNLOAD_URLS,
  DESKTOP_PLATFORM_DETAILS,
  DESKTOP_PLATFORMS,
  DESKTOP_RELEASE_URL,
  type DesktopInstaller,
  type DesktopPlatform,
  detectPhonePlatform,
  detectVisitorPlatform,
  installerLabel,
  installerPlatform,
  MAC_CHIP_HINT,
  type MacArchitecture,
  PHONE_PLATFORM_DETAILS,
  type PhonePlatform,
  phonePlatformOrder,
  publishedInstallers,
  readMacArchitecture,
  type UserAgentData,
  type VisitorPlatform,
  visitorInstaller,
} from '../../features/marketing/core/desktopDownloads';
import type { Tone } from '../../features/marketing/core/tones';
import { analytics } from '../utils/utilAnalytic';
import { setPageSeo } from '../utils/utilSeo';
import { DevicesScene } from './DevicesScene';
import './RouteDownload.css';

// The same QR artwork as the app's Settings → Downloads page
// (apps/web/src/lib/design), copied because the two apps share no package.
const STORE_QR_CODES = { ios: AppStoreQr, android: PlayStoreQr };

/** Undefined until the browser answers; `unknown` once it can't say. */
type ChipAnswer = MacArchitecture | 'unknown' | undefined;

async function loadMacArchitecture(set: (answer: ChipAnswer) => void) {
  const browser = navigator as Navigator & { userAgentData?: UserAgentData };
  set((await readMacArchitecture(browser.userAgentData)) ?? 'unknown');
}

/** How a list of systems reads in a sentence: «macOS и Linux». */
const listed = (names: string[]) =>
  new Intl.ListFormat('ru', { type: 'conjunction' }).format(names);

export function RouteDownload() {
  return (
    <Show
      when={OPEN.installers.length || OPEN.phoneApps.length}
      fallback={<BrowserOnly />}
    >
      <PublishedApps />
    </Show>
  );
}

const PLANNED_APPS: readonly {
  name: string;
  detail: string;
  tone: Tone;
  /** The lines of its picture, on a sheet of 96 by 64. */
  lines: readonly string[];
}[] = [
  {
    name: 'Mac',
    detail: 'Apple Silicon',
    tone: 'mail',
    lines: [
      'M20 48V14a5 5 0 0 1 5-5h46a5 5 0 0 1 5 5v34',
      'M8 48h80l-4 7H12z',
      'M42 9h12v4H42z',
    ],
  },
  {
    name: 'Linux',
    detail: 'x86_64',
    tone: 'call',
    lines: [
      'M17 8h62a5 5 0 0 1 5 5v38a5 5 0 0 1-5 5H17a5 5 0 0 1-5-5V13a5 5 0 0 1 5-5z',
      'M26 24l9 8-9 8',
      'M42 41h17',
    ],
  },
  {
    name: 'iPhone',
    detail: 'App Store',
    tone: 'doc',
    lines: [
      'M39 4h18a7 7 0 0 1 7 7v42a7 7 0 0 1-7 7H39a7 7 0 0 1-7-7V11a7 7 0 0 1 7-7z',
      'M43 10h10',
      'M41 32l5 5 9-10',
    ],
  },
  {
    name: 'Android',
    detail: 'Google Play',
    tone: 'task',
    lines: [
      'M37 4h22a4 4 0 0 1 4 4v48a4 4 0 0 1-4 4H37a4 4 0 0 1-4-4V8a4 4 0 0 1 4-4z',
      'M48 9.9v.2',
      'M42 26h12M42 34h12M42 42h7',
    ],
  },
];

/** The page while no app is published: Rox in the browser, the apps to come. */
function BrowserOnly() {
  setPageSeo({
    title: 'Rox в браузере: ничего не нужно устанавливать',
    description:
      'Rox работает в браузере на компьютере и телефоне. Приложения для Mac, Linux, iPhone и Android появятся позже.',
    path: '/download',
    lang: 'ru',
  });
  return (
    <Page tone="mail">
      <PageHero
        icon={<RoxAppIcon size={64} />}
        heading="Rox уже в браузере"
        lead="Устанавливать ничего не нужно: войдите и работайте с компьютера или телефона."
      >
        <OpenInBrowser>Открыть Rox</OpenInBrowser>
      </PageHero>
      <div class="rx-section">
        <div class="rx-tile rx-stage rx-stage--wide">
          <DevicesScene />
        </div>
      </div>
      <section class="rx-section rx-planned" aria-labelledby="planned">
        <h2 id="planned" class="rx-sr-only">
          Приложения
        </h2>
        <ul class="rx-apps">
          <For each={PLANNED_APPS}>
            {(app) => (
              <li class="rx-card" data-tone={app.tone} data-rise>
                <svg
                  class="rx-lines"
                  viewBox="0 0 96 64"
                  width="96"
                  height="64"
                  aria-hidden="true"
                >
                  <For each={app.lines}>
                    {(line, index) => (
                      <path
                        d={line}
                        pathLength="1"
                        style={{ '--i': index() }}
                      />
                    )}
                  </For>
                </svg>
                <strong>{app.name}</strong>
                <small>{app.detail}</small>
                <span class="rx-soon">Скоро</span>
              </li>
            )}
          </For>
        </ul>
      </section>
      <PageEnd />
    </Page>
  );
}

/** For visitors whose system has no published app. */
function OpenInBrowser(props: { children: JSX.Element }) {
  return (
    <a class="rx-button rx-button-big" href="/app" target="_self">
      {props.children}
    </a>
  );
}

function PublishedApps() {
  const installers = publishedInstallers();
  // The Intel Mac installer is offered once it is published.
  const intel = installers.includes('macos-intel');
  const systems = listed(
    DESKTOP_PLATFORMS.filter(
      (platform) =>
        installers.includes(platform) || (platform === 'macos' && intel)
    ).map((platform) => DESKTOP_PLATFORM_DETAILS[platform].label)
  );
  setPageSeo({
    title: 'Скачать Rox',
    description: systems
      ? `Приложение Rox для ${systems}.`
      : 'Приложение Rox для телефона.',
    path: '/download',
    lang: 'ru',
  });

  const [visitor, setVisitor] = createSignal<VisitorPlatform>();
  const [phone, setPhone] = createSignal<PhonePlatform>();
  const [chip, setChip] = createSignal<ChipAnswer>();

  onMount(() => {
    const { userAgent, maxTouchPoints } = navigator;
    const visiting = detectVisitorPlatform(userAgent, maxTouchPoints);
    setVisitor(visiting);
    setPhone(detectPhonePlatform(userAgent, maxTouchPoints));
    // Only a Mac's own browser can say which chip it has. readMacArchitecture
    // never rejects: a refused hint reads as unknown.
    if (intel && visiting === 'macos') void loadMacArchitecture(setChip);
  });

  return (
    <Page>
      <PageHero
        icon={<RoxAppIcon size={64} />}
        heading="Скачайте Rox"
        lead={
          systems ? `Приложение для ${systems}.` : 'Приложение для телефона.'
        }
      />
      {/* Phones get the mobile apps, never the desktop installers. */}
      <Show when={!OPEN.phoneApps.includes(phone() ?? 'ios')}>
        <p class="rx-section rx-downloads rx-phone-only">
          <OpenInBrowser>Открыть Rox в браузере</OpenInBrowser>
        </p>
      </Show>
      <Show when={OPEN.phoneApps.length}>
        <ul
          class="rx-section rx-downloads rx-phone-only"
          aria-label="Приложения для телефона"
        >
          <For each={phonePlatformOrder(phone())}>
            {(platform, index) => (
              <li>
                <a
                  class="rx-button rx-button-big"
                  classList={{ 'rx-button-line': index() > 0 }}
                  href={PHONE_PLATFORM_DETAILS[platform].url}
                >
                  Скачать для {PHONE_PLATFORM_DETAILS[platform].device}
                </a>
                <small>{PHONE_PLATFORM_DETAILS[platform].store}</small>
              </li>
            )}
          </For>
        </ul>
      </Show>

      <div class="rx-section rx-downloads rx-desktop-only">
        <Show
          when={installerPlatform(visitor())}
          fallback={
            <Show
              when={installers.length}
              fallback={<OpenInBrowser>Открыть Rox в браузере</OpenInBrowser>}
            >
              <AnyInstaller visitor={visitor()} intel={intel} />
            </Show>
          }
        >
          {(platform) => (
            <VisitorInstaller
              platform={platform()}
              intel={intel}
              chip={chip()}
            />
          )}
        </Show>
        <Show when={installers.length}>
          <p>
            <a href={DESKTOP_RELEASE_URL} target="_blank" rel="noreferrer">
              Все версии
            </a>
          </p>
        </Show>
      </div>

      <Show when={OPEN.phoneApps.length}>
        <MobileQrCodes />
      </Show>
    </Page>
  );
}

/** A tracked link to an installer. */
function InstallerLink(props: {
  platform: DesktopInstaller;
  class?: string;
  'aria-label'?: string;
  children: JSX.Element;
}) {
  return (
    <a
      class={props.class}
      href={DESKTOP_DOWNLOAD_URLS[props.platform]}
      aria-label={props['aria-label']}
      // A full request, so the edge redirect serves the installer.
      target="_self"
      onClick={() =>
        analytics.trackPosthog('desktop_download_clicked', {
          platform: props.platform,
          source: 'marketing',
        })
      }
    >
      {props.children}
    </a>
  );
}

/**
 * The installer for the visitor's computer, with the others as quiet links so
 * they stay reachable. On a Mac, once Intel is published, the button is for
 * the chip the browser reports (Apple Silicon when it can't say), the other
 * chip is the first link, and a browser that can't say gets a hint on finding
 * the chip.
 */
function VisitorInstaller(props: {
  platform: DesktopPlatform;
  intel: boolean;
  chip: ChipAnswer;
}) {
  const onMac = () => props.platform === 'macos';
  const primary = () =>
    visitorInstaller(
      props.platform,
      props.chip === 'unknown' ? undefined : props.chip,
      props.intel
    );
  const others = () =>
    publishedInstallers().filter((installer) => installer !== primary());
  const label = (installer: DesktopInstaller) =>
    installerLabel(installer, props.intel, onMac());

  return (
    <>
      <ul aria-label="Приложения для компьютера">
        <li>
          <InstallerLink platform={primary()} class="rx-button rx-button-big">
            Скачать для {label(primary())}
          </InstallerLink>
          <small>{DESKTOP_PLATFORM_DETAILS[primary()].requirement}</small>
        </li>
      </ul>
      <Show when={others().length}>
        <p>
          Есть и для{' '}
          <For each={others()}>
            {(installer, index) => (
              <>
                <Show when={index() > 0}>, </Show>
                <InstallerLink
                  platform={installer}
                  aria-label={`Скачать для ${label(installer)}`}
                >
                  {label(installer)}
                </InstallerLink>
              </>
            )}
          </For>
        </p>
      </Show>
      <Show when={onMac() && props.intel && props.chip === 'unknown'}>
        <p>{MAC_CHIP_HINT}</p>
      </Show>
    </>
  );
}

/**
 * Every installer as an equal choice, for a computer Rox has no installer
 * for (Windows, ChromeOS) or one it can't detect, with the web app as the way
 * to use Rox there.
 */
function AnyInstaller(props: {
  visitor: VisitorPlatform | undefined;
  intel: boolean;
}) {
  return (
    <>
      <ul aria-label="Приложения для компьютера">
        <For each={publishedInstallers()}>
          {(platform) => (
            <li>
              <InstallerLink
                platform={platform}
                class="rx-button rx-button-big rx-button-line"
              >
                Скачать для {installerLabel(platform, props.intel, false)}
              </InstallerLink>
              <small>{DESKTOP_PLATFORM_DETAILS[platform].requirement}</small>
            </li>
          )}
        </For>
      </ul>
      <p>
        {props.visitor === 'windows'
          ? 'Приложения для Windows пока нет.'
          : 'Другой компьютер?'}{' '}
        <a href="/app" target="_self">
          Откройте Rox в браузере
        </a>
      </p>
    </>
  );
}

/** The phone apps for someone reading the page on a computer. */
function MobileQrCodes() {
  return (
    <section
      class="rx-section rx-spaced rx-downloads rx-desktop-only"
      aria-labelledby="mobile"
    >
      <h2 id="mobile">Rox на телефоне</h2>
      <p>Наведите камеру на код</p>
      <ul class="rx-codes">
        <For each={phonePlatformOrder(undefined)}>
          {(platform) => (
            <li>
              <Dynamic
                component={STORE_QR_CODES[platform]}
                role="img"
                aria-label={`Код для ${PHONE_PLATFORM_DETAILS[platform].store}`}
              />
              <a href={PHONE_PLATFORM_DETAILS[platform].url}>
                {PHONE_PLATFORM_DETAILS[platform].store}
              </a>
            </li>
          )}
        </For>
      </ul>
    </section>
  );
}
