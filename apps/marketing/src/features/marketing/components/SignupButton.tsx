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
import { LOGIN_PATH, SIGNUP_PATH } from '../core/site-links';

/** The website's one call to action. `event` names the place it was pressed. */
export function SignupButton(props: {
  event: string;
  big?: boolean;
  line?: boolean;
  label?: string;
  login?: boolean;
  demo?: DemoCase;
}) {
  const [path, setPath] = createSignal<string>();
  onMount(() => {
    const refresh = () => setPath(props.login ? LOGIN_PATH : journeyHref());
    refresh();
    window.addEventListener('pageshow', refresh);
    window.addEventListener('storage', refresh);
    onCleanup(() => {
      window.removeEventListener('pageshow', refresh);
      window.removeEventListener('storage', refresh);
    });
  });
  const demo = () => props.demo ?? selectedDemo();
  const initial = props.login ? LOGIN_PATH : SIGNUP_PATH;
  const href = () =>
    path() ? journeyPath(path() ?? initial, demo()) : initial;
  return (
    <a
      class={props.login ? 'rx-nav-item rx-nav-login' : 'rx-button'}
      classList={{ 'rx-button-big': props.big, 'rx-button-line': props.line }}
      href={path() ? buildAppPath(href()) : initial}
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
      {props.login
        ? 'Войти'
        : path() === '/app/onboarding'
          ? 'Продолжить настройку'
          : props.demo
            ? 'Продолжить в Rox'
            : (props.label ?? 'Зарегистрироваться')}
    </a>
  );
}
