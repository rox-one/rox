import { handleSignupLinkClick } from '../../../app/utils/utilCta';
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
      onClick={(event) => handleSignupLinkClick(event, SIGNUP_PATH)}
    >
      Зарегистрироваться
    </a>
  );
}
