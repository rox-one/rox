import { handleCtaClick } from '../../../app/utils/utilCta';
import { SIGNUP_PATH } from '../core/site-links';

/** The website's one call to action. `event` names the place it was pressed. */
export function SignupButton(props: { event: string; big?: boolean }) {
  return (
    <a
      class="rx-button"
      classList={{ 'rx-button-big': props.big }}
      href={SIGNUP_PATH}
      target="_self"
      data-cta={props.event}
      onClick={(event) => {
        // A click that opens a new tab or window follows the plain link.
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
          return;
        handleCtaClick(event, props.event);
      }}
    >
      Зарегистрироваться
    </a>
  );
}
