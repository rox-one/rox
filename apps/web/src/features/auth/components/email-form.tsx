import { inEnglish, t } from '@app/lib/i18n';
import ArrowLeft from '@icon/system/regular/arrow-left.svg';
import ArrowRight from '@icon/system/regular/arrow-right.svg';
import { Show } from 'solid-js';
import { entryCopy } from './entry-copy';
import { AuthButton, FormError, FormInput } from './form-fields';

/** The sign-in card stays English in every interface language. */
const emailOrUsername = () =>
  inEnglish(() => t('deviceSignIn.emailOrUsername'));

export function EmailForm(props: {
  email: string;
  /** Sign-in also takes a username; a new account needs an address. */
  acceptsUsername: boolean;
  password: string;
  passwordRequired: boolean;
  sending: boolean;
  error?: string;
  onEmailInput: (value: string) => void;
  onPasswordInput: (value: string) => void;
  onSubmit: () => void;
  onBack?: () => void;
}) {
  const copy = () => entryCopy();
  return (
    <form
      class="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        props.onSubmit();
      }}
    >
      <FormInput
        id="email"
        type={props.acceptsUsername ? 'text' : 'email'}
        inputMode="email"
        autocomplete={props.acceptsUsername ? 'username' : 'email'}
        label={props.acceptsUsername ? emailOrUsername() : undefined}
        placeholder={
          props.acceptsUsername ? emailOrUsername() : 'name@company.com'
        }
        value={props.email}
        onInput={props.onEmailInput}
      />
      <Show when={props.passwordRequired}>
        <FormInput
          id="password"
          type="password"
          placeholder={copy().passwordPlaceholder}
          value={props.password}
          onInput={props.onPasswordInput}
        />
      </Show>
      <FormError message={props.error} />
      <AuthButton
        type="submit"
        disabled={props.sending}
        aria-label={copy().continue}
        title={copy().continue}
      >
        <ArrowRight class="size-6 shrink-0" aria-hidden="true" />
      </AuthButton>
      <Show when={props.onBack}>
        <AuthButton
          variant="ghost"
          onClick={props.onBack}
          aria-label={copy().back}
          title={copy().back}
        >
          <ArrowLeft class="size-6 shrink-0" aria-hidden="true" />
        </AuthButton>
      </Show>
    </form>
  );
}
