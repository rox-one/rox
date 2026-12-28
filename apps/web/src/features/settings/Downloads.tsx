import { useAnalytics } from '@app/lib/analytics/analytics-context';
import { t } from '@app/lib/i18n';
import { storeListingUrl } from '@core/mobile/native-update-link';
import { fireAndForget } from '@core/util/fireAndForget';
import { isPlatform } from '@core/util/platform';
import { openExternalUrl } from '@core/util/url';
import { Badge, Button, buttonClasses } from '@ui';
import { createSignal, For, onMount, Show } from 'solid-js';
import { match } from 'ts-pattern';
import { PhoneModel } from './components/phone-model';
import {
  DESKTOP_DOWNLOAD_URLS,
  type DesktopPlatform,
  desktopInstallers,
  detectDesktopPlatform,
  installerSystem,
  type MacArchitecture,
  publishedInstallers,
  readMacArchitecture,
  type UserAgentData,
} from './core/desktop-downloads';
import {
  SettingsCard,
  SettingsPage,
  SettingsRow,
  SettingsSection,
} from './primitives';
import { createEntrance } from './primitives/entrance';

const PHONES = [
  { platform: 'ios', device: 'iPhone', store: 'App Store' },
  { platform: 'android', device: 'Android', store: 'Google Play' },
] as const;

/** An app nobody can install yet: a label in place of its links. */
function ComingSoonRow(props: { label: string; description: string }) {
  return (
    <SettingsRow label={props.label} description={props.description}>
      <Badge variant="secondary" size="sm">
        {t('common.comingSoon')}
      </Badge>
    </SettingsRow>
  );
}

/**
 * Beside the Intel installer, the Mac one names its chip too, and off a Mac
 * both also say they are for a Mac.
 */
function downloadLabel(
  platform: DesktopPlatform,
  intel: boolean,
  onMac: boolean
): string {
  return match(platform)
    .with('linux', () => t('settingsDownloads.downloadForLinux'))
    .with('macos', () => {
      if (!intel) return t('settingsDownloads.downloadForMacos');
      return onMac
        ? t('settingsDownloads.downloadForAppleSilicon')
        : t('settingsDownloads.downloadForMacAppleSilicon');
    })
    .with('macos-intel', () =>
      onMac
        ? t('settingsDownloads.downloadForIntelMac')
        : t('settingsDownloads.downloadForMacIntel')
    )
    .exhaustive();
}

/** Both phones, each with its store, which opens once the store lists Rox. */
function PhoneApps() {
  let root!: HTMLUListElement;
  createEntrance(() => root);
  return (
    <ul
      ref={root}
      class="flex flex-wrap justify-center gap-x-16 gap-y-10 px-6 py-10"
    >
      <For each={PHONES}>
        {(phone) => {
          const url = storeListingUrl(phone.platform);
          return (
            <li data-enter class="flex flex-col items-center gap-4">
              <PhoneModel platform={phone.platform} />
              <span class="text-base font-medium text-ink">{phone.device}</span>
              <Button
                variant="secondary"
                size="md"
                disabled={!url}
                onClick={() => url && openExternalUrl(url)}
              >
                {phone.store}
                <Show when={!url}>
                  <Badge variant="secondary" size="sm">
                    {t('common.comingSoon')}
                  </Badge>
                </Show>
              </Button>
            </li>
          );
        }}
      </For>
    </ul>
  );
}

/**
 * The desktop installer for this computer and the phone apps. The desktop app
 * itself gets only the phones; phones and the mobile apps have no Downloads
 * page.
 */
export function Downloads() {
  const inDesktopApp = isPlatform('desktop');
  const installers = publishedInstallers();
  const hasPhoneApp = PHONES.some((phone) => storeListingUrl(phone.platform));
  const description = () => {
    if (!hasPhoneApp && (inDesktopApp || !installers.length))
      return t('settingsDownloads.descriptionSoon');
    return inDesktopApp
      ? t('settingsDownloads.descriptionInDesktopApp')
      : t('settingsDownloads.description');
  };

  return (
    <SettingsPage
      title={t('settingsDownloads.title')}
      description={description()}
    >
      <Show when={!inDesktopApp}>
        <DesktopDownload published={installers} />
      </Show>
      <SettingsSection
        title={t('settingsDownloads.mobileTitle')}
        target="Mobile app"
        description={
          hasPhoneApp ? undefined : t('settingsDownloads.mobileSoon')
        }
      >
        <SettingsCard>
          <PhoneApps />
        </SettingsCard>
      </SettingsSection>
    </SettingsPage>
  );
}

/**
 * What the leading installer needs, or where installers exist at all. A Mac
 * whose chip is still unknown gets the requirement both Mac installers share.
 */
function requirement(
  platform: DesktopPlatform | undefined,
  chipKnown: boolean
): string {
  return match(platform)
    .with('macos', () =>
      chipKnown
        ? t('settingsDownloads.macosRequirement')
        : t('settingsDownloads.macosAnyChipRequirement')
    )
    .with('macos-intel', () => t('settingsDownloads.macosIntelRequirement'))
    .with('linux', () => t('settingsDownloads.linuxRequirement'))
    .with(undefined, () => t('settingsDownloads.desktopPlatforms'))
    .exhaustive();
}

/** Chromium's answer to which processor this Mac has; others give none. */
async function loadMacArchitecture(
  set: (architecture: MacArchitecture | undefined) => void
) {
  const browser = navigator as Navigator & { userAgentData?: UserAgentData };
  set(await readMacArchitecture(browser.userAgentData));
}

/**
 * The detected platform's installer leads; the others are secondary choices.
 * On a Mac, once the Intel installer is published, Apple silicon and Intel
 * sit side by side: the browser's own architecture leads when it says, and
 * Apple silicon with a hint on finding the chip when it doesn't. A computer
 * with no published installer gets them all as equals.
 */
function DesktopDownload(props: { published: DesktopPlatform[] }) {
  const analytics = useAnalytics();
  const detected = detectDesktopPlatform(navigator.userAgent);
  const published = props.published;
  const intel =
    published.includes('macos') && published.includes('macos-intel');
  const choosesMac = detected === 'macos' && intel;
  // Undefined until the browser answers; `unknown` once it can't say.
  const [architecture, setArchitecture] = createSignal<
    MacArchitecture | 'unknown'
  >();
  onMount(() => {
    if (!choosesMac) return;
    fireAndForget(
      loadMacArchitecture((value) => setArchitecture(value ?? 'unknown')),
      'settings.downloads.mac-architecture'
    );
  });

  const platforms = () => {
    const known = architecture();
    return desktopInstallers({
      system: detected,
      architecture: known === 'unknown' ? undefined : known,
      published,
    });
  };
  const primary = () =>
    platforms().find((platform) => installerSystem(platform) === detected);
  // Off those systems, a single one on offer still states what it needs.
  const described = () => {
    const systems = new Set(published.map(installerSystem));
    return primary() ?? (systems.size === 1 ? platforms()[0] : undefined);
  };

  return (
    <SettingsSection
      title={t('settingsDownloads.desktopTitle')}
      target="Desktop app"
    >
      <SettingsCard>
        <Show
          when={published.length}
          fallback={
            <ComingSoonRow
              label={t('settingsDownloads.desktopApp')}
              description={t('settingsDownloads.desktopSoon')}
            />
          }
        >
          <SettingsRow
            label={t('settingsDownloads.desktopDownload')}
            description={
              <>
                {requirement(
                  described(),
                  !intel ||
                    (architecture() !== undefined &&
                      architecture() !== 'unknown')
                )}
                <Show when={architecture() === 'unknown'}>
                  <span class="block">
                    {t('settingsDownloads.macChipHint')}
                  </span>
                </Show>
              </>
            }
            stackOnNarrow
          >
            <div class="flex flex-wrap gap-2">
              <For each={platforms()}>
                {(platform) => (
                  <a
                    href={DESKTOP_DOWNLOAD_URLS[platform]}
                    class={buttonClasses({
                      variant: platform === primary() ? 'primary' : 'secondary',
                      size: 'md',
                    })}
                    onClick={() =>
                      analytics.track('desktop_download_clicked', {
                        platform,
                        source: 'app_settings',
                      })
                    }
                  >
                    {downloadLabel(platform, intel, detected === 'macos')}
                  </a>
                )}
              </For>
            </div>
          </SettingsRow>
        </Show>
      </SettingsCard>
    </SettingsSection>
  );
}
