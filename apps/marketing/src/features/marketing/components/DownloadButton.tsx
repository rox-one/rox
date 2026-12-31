import { createSignal, onMount, Show } from 'solid-js';
import { isPhoneOrTablet } from '../core/desktopDownloads';
import { DOWNLOAD_LINK } from '../core/site-links';
import './download-button.css';

export function useMobile() {
  const [mobile, setMobile] = createSignal(false);
  onMount(() => setMobile(isPhoneOrTablet()));
  return mobile;
}

/** Copy only the public address, never the user's query or a particular build. */
export function CopyForDesktop() {
  const [status, setStatus] = createSignal('');
  const copy = async () => {
    const url = new URL(DOWNLOAD_LINK.href, window.location.origin).href;
    try {
      await navigator.clipboard.writeText(url);
      setStatus('Ссылка скопирована');
    } catch {
      setStatus(url);
    }
  };
  return (
    <div class="rx-copy-desktop">
      <button type="button" onClick={copy}>
        Скопировать ссылку для компьютера
      </button>
      <span role="status">{status()}</span>
    </div>
  );
}

export function DownloadButton() {
  const mobile = useMobile();
  return (
    <>
      <a
        class="rx-button rx-button-big rx-button-line"
        href={mobile() ? '/app' : DOWNLOAD_LINK.href}
        target={mobile() ? '_self' : undefined}
      >
        {mobile() ? 'Открыть в браузере' : DOWNLOAD_LINK.title}
      </a>
      <Show when={mobile()}>
        <CopyForDesktop />
      </Show>
    </>
  );
}
