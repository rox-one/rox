import { createSignal, onMount, Show } from 'solid-js';
import {
  askForInstaller,
  DESKTOP_PLATFORM_DETAILS,
  type DesktopPlatform,
  visitorInstaller,
} from '../core/desktopDownloads';
import { DOWNLOAD_LINK } from '../core/site-links';

/**
 * Offers the file for the visitor's own computer by name. The click goes through
 * the download page, which starts the file: the apps are not signed, and only that
 * page says how to open them and who should not install them yet.
 */
export function DownloadButton() {
  const [platform, setPlatform] = createSignal<DesktopPlatform>();
  onMount(() => setPlatform(visitorInstaller()));
  return (
    <>
      <a
        class="rx-button rx-button-big rx-button-line"
        href={DOWNLOAD_LINK.href}
        onClick={(event) => {
          // A click that opens a new tab or window follows the plain link.
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
            return;
          askForInstaller(platform());
        }}
      >
        <Show when={platform()} fallback={DOWNLOAD_LINK.title}>
          {(name) => (
            <>Скачать для {DESKTOP_PLATFORM_DETAILS[name()].visitor}</>
          )}
        </Show>
      </a>
      <Show when={platform()}>
        {(name) => <InstallerNeeds platform={name()} />}
      </Show>
    </>
  );
}

/** What the offered file runs on, when the platform lists requirements. */
export function InstallerNeeds(props: { platform: DesktopPlatform }) {
  const details = () => DESKTOP_PLATFORM_DETAILS[props.platform];
  return (
    <Show when={details().requirement}>
      {(requirement) => (
        <small class="rx-needs rx-computer-only">
          {requirement()}.
          <Show when={details().otherwise}>
            <br />
            {details().otherwise}
          </Show>
        </small>
      )}
    </Show>
  );
}
