import { fireOnboardingConfetti } from '@app/features/auth/motion/confetti';
import { pushOnboardingToast } from '@app/features/auth/motion/onboarding-toast-stack';
import {
  isAllowedHandle,
  mailboxAddress,
  normalizeMailboxHandle,
} from '@core/constant/mailbox-handle';
import { fireAndForget } from '@core/util/fireAndForget';
import { createSignal, Show } from 'solid-js';
import { ContinueButton } from '../components/controls';
import { useOnboardingContext } from '../context/onboarding-context';

/** Claims the account's required first-party address before optional imports. */
export function HandleStep(props: { onContinue: () => void }) {
  const context = useOnboardingContext();
  const viewer = context.viewer();
  const claimed = viewer.t === 'signed-in' ? viewer.viewer.handle : undefined;
  const [handle, setHandle] = createSignal(claimed ?? '');
  const [claiming, setClaiming] = createSignal(false);
  const [error, setError] = createSignal<string>();

  const submit = async () => {
    const value = normalizeMailboxHandle(handle());
    if (claiming() || !isAllowedHandle(value)) return;
    setClaiming(true);
    setError();
    try {
      await context.claimHandle(value);
      fireOnboardingConfetti();
      pushOnboardingToast(
        `Юзернейм @${value} выбран`,
        `Почта ${mailboxAddress(value)} и профиль rox.one/@${value}`
      );
      props.onContinue();
    } catch (cause) {
      setError(
        cause instanceof Error && cause.message
          ? cause.message
          : 'Это имя не удалось занять. Попробуйте другое.'
      );
    } finally {
      setClaiming(false);
    }
  };

  const invalid = () => Boolean(handle() && !isAllowedHandle(handle()));

  return (
    <form
      class="mx-auto flex w-full max-w-sm flex-col gap-5 py-4"
      onSubmit={(event) => {
        event.preventDefault();
        fireAndForget(submit(), 'onboarding');
      }}
    >
      <header class="flex flex-col gap-3 text-center">
        <h1
          tabindex="-1"
          class="font-[Roboto_Slab_Variable] text-[30px] font-[315] leading-[1.2] tracking-[-.025em] outline-none sm:text-[34px]"
        >
          Придумайте имя Rox.
        </h1>
        <p class="font-[Inter_Variable] text-sm font-normal leading-6 text-ink-muted [text-wrap:balance]">
          Имя — ваш обязательный адрес Rox. Дальше можно импортировать внешний
          ящик, но для работы пространства он не нужен.
        </p>
      </header>
      <div class="flex flex-col gap-2 text-left">
        <label
          for="onboarding-handle"
          class="text-xs font-medium text-ink-muted"
        >
          Имя
        </label>
        <span
          id="handle-step-hint"
          class="text-[11px] leading-4 text-ink-extra-muted"
        >
          3–32 символа: строчные буквы, цифры, точка, _ или -
        </span>
        <div
          class={
            invalid() || error()
              ? 'flex h-14 w-full items-center gap-2 rounded-2xl border border-failure/60 bg-failure-bg/20 p-1 pl-4 transition-[border-color,box-shadow,background-color] duration-150 focus-within:border-failure focus-within:ring-2 focus-within:ring-failure/15 motion-reduce:transition-none'
              : 'flex h-14 w-full items-center gap-2 rounded-2xl border border-edge bg-input p-1 pl-4 transition-[border-color,box-shadow,background-color] duration-150 hover:border-ink/25 focus-within:border-ink/50 focus-within:ring-2 focus-within:ring-ink/10 motion-reduce:transition-none'
          }
        >
          <input
            id="onboarding-handle"
            name="onboarding-handle"
            type="text"
            autocomplete="username"
            autocorrect="off"
            autocapitalize="none"
            spellcheck={false}
            enterkeyhint="done"
            placeholder="username"
            autofocus
            required
            minlength={3}
            value={handle()}
            disabled={claiming()}
            aria-invalid={invalid() || Boolean(error()) || undefined}
            aria-describedby={
              error()
                ? 'handle-step-hint handle-step-server-error'
                : invalid()
                  ? 'handle-step-hint handle-step-error'
                  : 'handle-step-hint'
            }
            onInput={(event) => {
              setError();
              setHandle(normalizeMailboxHandle(event.currentTarget.value));
            }}
            class="obf-input min-w-0 flex-1 bg-transparent font-[Inter_Variable] text-[14px] leading-none font-normal text-ink placeholder:text-ink-placeholder focus:outline-none disabled:opacity-50"
          />
          <span
            translate="no"
            class="inline-flex h-11 shrink-0 select-none items-center rounded-xl border border-edge bg-surface px-3.5 font-[Inter_Variable] text-[14px] leading-none font-normal text-ink-extra-muted"
          >
            @rox.one
          </span>
        </div>
      </div>
      <Show when={isAllowedHandle(handle())}>
        <div class="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-edge bg-surface-1/85 px-3.5 py-2.5 text-xs text-ink-muted">
          <span
            translate="no"
            class="rounded-md border border-edge-muted bg-surface-4 px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink"
          >
            @{handle()}
          </span>
          <span class="min-w-0 break-all font-medium text-ink">
            {mailboxAddress(handle())}
          </span>
        </div>
      </Show>
      <Show when={invalid()}>
        <p
          id="handle-step-error"
          role="alert"
          class="text-xs leading-relaxed text-failure-ink"
        >
          Используйте 3–32 строчные буквы, цифры, точки, подчёркивания или
          дефисы. Зарезервированные имена, точки в начале и в конце, а также
          двойные точки не допускаются.
        </p>
      </Show>
      <Show when={error()}>
        <p
          id="handle-step-server-error"
          role="alert"
          class="text-xs leading-relaxed text-failure-ink"
        >
          {error()}
        </p>
      </Show>
      <ContinueButton
        label={claiming() ? 'Закрепляем имя…' : 'Продолжить'}
        disabled={claiming() || !isAllowedHandle(handle())}
        onClick={() => fireAndForget(submit(), 'onboarding')}
      />
    </form>
  );
}
