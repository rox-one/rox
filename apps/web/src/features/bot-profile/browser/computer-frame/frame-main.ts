import RFB from '@novnc/novnc';
import type { ScreenFrameState, ShowScreen } from './protocol';

/**
 * Runs inside the sandboxed srcdoc frame of a bot's computer: an opaque origin
 * that may connect to that one computer and nowhere else. The bot controls every
 * byte noVNC parses here, so a decoder bug reaches neither the app nor a network.
 */

const tell = (state: ScreenFrameState) => parent.postMessage(state, '*');

function show({ address, password, control }: ShowScreen) {
  const screen = document.getElementById('screen');
  if (!screen) return;
  const rfb = new RFB(screen, address, {
    shared: true,
    credentials: { password },
  });
  // The computer holds a password to look to looking; this keeps the pointer's
  // shape and the keyboard from suggesting otherwise.
  rfb.viewOnly = !control;
  rfb.focusOnClick = control;
  rfb.scaleViewport = true;
  rfb.addEventListener('connect', () => tell('rox-computer-shown'));
  rfb.addEventListener('disconnect', () => tell('rox-computer-lost'));
  // Reached with the Tab key.
  if (control) addEventListener('focus', () => rfb.focus());
}

let started = false;
addEventListener('message', (event: MessageEvent<ShowScreen>) => {
  if (started || event.source !== parent) return;
  started = true;
  show(event.data);
});
tell('rox-computer-ready');
