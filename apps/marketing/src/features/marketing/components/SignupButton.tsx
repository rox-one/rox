import { createSignal, onCleanup, onMount } from 'solid-js';
import { buildAppPath } from '../../../app/utils/utilBaseUrl';
import { handleCtaClick } from '../../../app/utils/utilCta';
import {
  type DemoCase,
  journeyPath,
  recordDemo,
  selectedDemo,
} from '../core/demoJourney';
import { journeyHref } from '../core/navigation';
import { SIGNUP_PATH } from '../core/site-links';

/** The website's one call to action. `event` names the place it was pressed. */
export function SignupButton(props: {
  event: string;
  big?: boolean;
  demo?: DemoCase;
}) {
  const [path, setPath] = createSignal<string>();
  onMount(() => {
    const refresh = () => setPath(journeyHref());
    refresh();
    window.addEventListener('pageshow', refresh);
    window.addEventListener('storage', refresh);
    onCleanup(() => {
      window.removeEventListener('pageshow', refresh);
      window.removeEventListener('storage', refresh);
    });
  });
  const demo = () => props.demo ?? selectedDemo();
  const href = () =>
    path() ? journeyPath(path() ?? SIGNUP_PATH, demo()) : SIGNUP_PATH;
  return (
    <a
      class="rx-button"
      classList={{ 'rx-button-big': props.big }}
      href={path() ? buildAppPath(href()) : SIGNUP_PATH}
      target="_self"
      data-cta={props.event}
      onClick={(event) => {
        if (demo()) {
          recordDemo('case_selected', demo());
          recordDemo('continue', demo());
        }
        // A click that opens a new tab or window follows the plain link.
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
          return;
        handleCtaClick(event, props.event, href());
      }}
    >
      {path() === '/app/onboarding'
        ? 'Продолжить настройку'
        : props.demo
          ? 'Продолжить в Rox'
          : 'Зарегистрироваться'}
    </a>
  );
}
