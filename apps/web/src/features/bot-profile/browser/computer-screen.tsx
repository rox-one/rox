import { vncFrameDocument } from '@app/features/agent-screen/transports/vnc-frame/document';
import { makeEventListener } from '@solid-primitives/event-listener';
import { createResource, Show } from 'solid-js';
import { parseComputerLink } from './browser';
import type { ScreenFrameState, ShowScreen } from './computer-frame/protocol';

/** noVNC and the frame's own code. A sizeable chunk: loaded only when a screen
 *  opens. */
async function loadFrameCode(): Promise<string> {
  const { default: code } = await import(
    'virtual:sandboxed-frame/features/bot-profile/browser/computer-frame/frame-main'
  );
  return code;
}

/**
 * The screen of a bot's computer, drawn by noVNC in a frame of our own. No page
 * of the computer is ever shown: the bot could change one, and its scripts would
 * run here, with the network the computer doesn't have.
 */
export function ComputerScreen(props: {
  /** A link that [`isComputerScreenLink`] passed. Read once. */
  url: string;
  control: boolean;
  title: string;
  onShown(): void;
  /** The connection ended, or there never was one. */
  onLost(): void;
}) {
  let frame: HTMLIFrameElement | undefined;
  const link = parseComputerLink(props.url);
  const [code] = createResource(() =>
    loadFrameCode().catch(() => {
      props.onLost();
      return undefined;
    })
  );

  makeEventListener(window, 'message', (event: MessageEvent<unknown>) => {
    if (!link || !frame || event.source !== frame.contentWindow) return;
    const state = event.data as ScreenFrameState;
    if (state === 'rox-computer-ready') {
      const wanted: ShowScreen = { ...link, control: props.control };
      // Its origin is opaque, so no other target fits.
      frame.contentWindow?.postMessage(wanted, '*');
    } else if (state === 'rox-computer-shown') props.onShown();
    else if (state === 'rox-computer-lost') props.onLost();
  });

  return (
    <Show when={link && code()}>
      {(loaded) => (
        <iframe
          ref={frame}
          title={props.title}
          // Never `allow-same-origin`: it must not reach the app.
          sandbox="allow-scripts"
          allow=""
          referrerpolicy="no-referrer"
          srcdoc={vncFrameDocument(
            loaded(),
            link && new URL(link.address).origin
          )}
          tabIndex={props.control ? 0 : -1}
          class="absolute inset-0 size-full border-0"
        />
      )}
    </Show>
  );
}
