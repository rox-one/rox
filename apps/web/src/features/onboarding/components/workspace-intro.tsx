import { WorkspaceTexture } from '@app/components/WorkspaceTexture';
import { fireOnboardingConfetti } from '@app/features/auth/motion/confetti';
import { pushOnboardingToast } from '@app/features/auth/motion/onboarding-toast-stack';
import { RoxMark } from '@core/component/RoxMark';
import {
  isAllowedHandle,
  mailboxAddress,
  normalizeMailboxHandle,
} from '@core/constant/mailbox-handle';
import { fireAndForget } from '@core/util/fireAndForget';
import CheckIcon from '@icon/system/regular/check.svg';
import {
  createEffect,
  createSignal,
  createUniqueId,
  For,
  type JSX,
  Match,
  onCleanup,
  Show,
  Switch,
} from 'solid-js';
import type { Welcome } from '../core/team';
import {
  WORKSPACE_ACCENTS,
  type WorkspaceAccent,
} from '../core/workspace-accent';
import { ContinueButton } from './controls';
import './workspace-intro.css';

const ACCENT_NAMES: Record<string, string> = {
  Pearl: 'Жемчужный',
  Lilac: 'Лиловый',
  Coral: 'Коралловый',
  Amber: 'Янтарный',
  Mint: 'Мятный',
  Sky: 'Небесный',
};
const accentName = (name: string) => ACCENT_NAMES[name] ?? name;

/**
 * An onboarding-only introduction; the public homepage keeps its own hero.
 * Someone who already joined a team is welcomed to it instead of being asked
 * to create a workspace, and has no teammates to invite next. Without a
 * `welcome`, the step asks the viewer to create their workspace. When the
 * signed-in viewer has no `@rox.one` handle yet, the username claim field
 * sits right below the accent picker so both complete in one step.
 */
export function WorkspaceIntro(props: {
  accent: WorkspaceAccent;
  welcome?: Welcome;
  requiresHandle?: boolean;
  onSelectAccent: (name: string) => void;
  onContinue: (color: string, handle?: string) => void | Promise<void>;
  action?: JSX.Element;
}) {
  const accent = () => props.accent;
  createEffect(() => {
    if (accent().name === 'Pearl') props.onSelectAccent('Sky');
  });
  const [cleanHandle, setHandle] = createSignal('');
  const [claiming, setClaiming] = createSignal(false);
  const [handleError, setHandleError] = createSignal<string>();

  const handleInvalid = () =>
    Boolean(
      props.requiresHandle && cleanHandle() && !isAllowedHandle(cleanHandle())
    );
  const canContinue = () =>
    !claiming() && (!props.requiresHandle || isAllowedHandle(cleanHandle()));

  const submit = () => {
    if (!canContinue()) return;
    if (!props.requiresHandle) {
      fireAndForget(props.onContinue(accent().color), 'onboarding');
      return;
    }
    const value = cleanHandle();
    setClaiming(true);
    setHandleError(undefined);
    fireAndForget(
      (async () => {
        try {
          await props.onContinue(accent().color, value);
          fireOnboardingConfetti();
          pushOnboardingToast(
            `Юзернейм @${value} выбран`,
            `Почта ${mailboxAddress(value)} и профиль rox.one/@${value}`
          );
        } catch (cause) {
          setHandleError(
            cause instanceof Error && cause.message
              ? cause.message
              : 'Это имя не удалось занять. Попробуйте другое.'
          );
        } finally {
          setClaiming(false);
        }
      })(),
      'onboarding'
    );
  };

  const noiseId = createUniqueId();
  let burst!: HTMLDivElement;
  let burstAnimation: Animation | undefined;
  const celebrateAccent = () => {
    burstAnimation?.cancel();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    burstAnimation = burst.animate(
      [
        { transform: 'scale(.12)', opacity: 0 },
        { transform: 'scale(.5)', opacity: 0.24, offset: 0.2 },
        { transform: 'scale(1)', opacity: 0.1, offset: 0.6 },
        { transform: 'scale(1.2)', opacity: 0 },
      ],
      { duration: 1100, easing: 'cubic-bezier(.16,1,.3,1)' }
    );
  };
  onCleanup(() => burstAnimation?.cancel());

  // The accent swaps in one frame and the burst is the only motion. Easing
  // `--intro-accent` restyles the slide and repaints the glow, dot grid, icon
  // and burst on every frame, which made picking a color lag on phones.
  const changeAccent = (color: string) => {
    if (color === accent().name) return;
    props.onSelectAccent(color);
    celebrateAccent();
  };
  return (
    <form
      data-workspace-intro
      class="isolate mx-auto flex w-full max-w-lg flex-col items-center py-2 text-center sm:py-4"
      style={{ '--intro-accent': accent().color }}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <h1
        tabindex="-1"
        class="w-full font-[Roboto_Slab_Variable] text-[30px] font-[315] leading-[1.2] tracking-[-.025em] outline-none wrap-anywhere [text-wrap:balance] sm:text-[36px]"
      >
        <Switch fallback="Создайте рабочее пространство">
          <Match when={teamName(props.welcome)}>
            {(name) => `Добро пожаловать в ${name()}`}
          </Match>
          <Match when={props.welcome?.t === 'unknown'}>
            Добро пожаловать в Rox
          </Match>
        </Switch>
      </h1>
      <p class="mt-5 max-w-[460px] font-[Inter_Variable] text-sm font-normal leading-6 text-ink-muted sm:mt-6 sm:text-[15px] [text-wrap:balance]">
        <Show
          when={props.welcome && props.welcome.t !== 'workspace'}
          fallback="Выберите цвет рабочего пространства. Дальше вы подключите аккаунты и пригласите коллег."
        >
          Выберите акцентный цвет. Дальше вы подключите свои аккаунты и
          инструменты.
        </Show>
      </p>
      <div
        class="relative mt-6 flex h-32 w-full max-w-[400px] items-center justify-center sm:mt-8 sm:h-44"
        aria-label={`Предпросмотр рабочего пространства: ${accentName(accent().name)}`}
      >
        <div
          aria-hidden="true"
          class="pointer-events-none absolute left-1/2 top-1/2 -z-10 h-[450%] w-[300%] max-w-[calc(100vw-48px)] -translate-x-1/2 -translate-y-1/2"
        >
          <div
            aria-hidden="true"
            class="absolute inset-0"
            style={{
              background:
                'radial-gradient(ellipse 50% 50% at center, color-mix(in srgb, var(--intro-accent) 20%, transparent) 0%, color-mix(in srgb, var(--intro-accent) 8%, transparent) 18%, color-mix(in srgb, var(--intro-accent) 2%, transparent) 32%, color-mix(in srgb, var(--intro-accent) .5%, transparent) 48%, transparent 78%)',
              filter: 'blur(12px)',
            }}
          />
          <WorkspaceTexture accent="var(--intro-accent)" filterId={noiseId} />
        </div>
        <div
          class="pointer-events-none absolute -z-10 flex size-[min(560px,80vw)] items-center justify-center"
          aria-hidden="true"
        >
          <div
            ref={burst}
            data-accent-burst
            class="size-full opacity-0"
            style={{
              background:
                'radial-gradient(circle, var(--intro-accent) 0%, color-mix(in srgb, var(--intro-accent) 60%, transparent) 20%, transparent 65%)',
              'mask-image':
                'radial-gradient(circle, black 10%, transparent 70%)',
            }}
          >
            <svg class="size-full" aria-hidden="true">
              <rect
                width="100%"
                height="100%"
                filter={`url(#${noiseId})`}
                opacity=".45"
              />
            </svg>
          </div>
        </div>
        <button
          type="button"
          aria-label="Показать вспышку акцента"
          onClick={celebrateAccent}
          class="workspace-intro-icon base-header-logo relative flex size-20 items-center justify-center rounded-2xl bg-transparent drop-shadow-[0_5px_10px_rgba(74,125,160,0.12)] transition-transform duration-150 hover:scale-[1.03] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink motion-reduce:transition-none"
        >
          <RoxMark material="clear" cover state="intro" class="size-full" />
        </button>
      </div>
      <fieldset class="mt-6 w-full max-w-[270px]">
        <legend class="mb-3 w-full text-xs text-ink-muted">
          Ваш акцент{' '}
          <span class="text-ink-extra-muted">
            · {accentName(accent().name)}
          </span>
        </legend>
        <div class="flex justify-center gap-2">
          <For each={WORKSPACE_ACCENTS.filter((item) => item.name !== 'Pearl')}>
            {(item) => (
              <label
                data-accent-option={item.name}
                class="relative flex size-9 cursor-pointer items-center justify-center rounded-full transition-transform duration-150 hover:scale-105 active:scale-95 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink motion-reduce:transition-none"
              >
                <input
                  type="radio"
                  name="workspace-accent"
                  aria-label={accentName(item.name)}
                  class="sr-only"
                  checked={accent().name === item.name}
                  onChange={() => changeAccent(item.name)}
                />
                <span
                  class="box-content flex size-6 items-center justify-center rounded-full border-solid"
                  style={{
                    background: item.color,
                    'background-clip': 'padding-box',
                    'border-width':
                      accent().name === item.name
                        ? 'var(--workspace-accent-ring-width, 4px)'
                        : '0px',
                    'border-color':
                      'var(--workspace-accent-ring-color, var(--color-ink))',
                    'box-shadow':
                      'inset 0 1px 1px #ffffff66, inset 0 -1px 1px #00000030',
                  }}
                >
                  {accent().name === item.name && (
                    <CheckIcon class="size-3.5 text-surface" />
                  )}
                </span>
              </label>
            )}
          </For>
        </div>
      </fieldset>
      <Show when={props.requiresHandle}>
        <div class="mt-6 flex w-full max-w-[360px] flex-col gap-2 text-left">
          <label
            for="onboarding-handle"
            class="text-xs font-medium text-ink-muted"
          >
            Имя пользователя
          </label>
          <span
            id="onboarding-handle-hint"
            class="text-[11px] leading-4 text-ink-extra-muted"
          >
            3–32 символа: строчные буквы, цифры, точка, _ или -
          </span>
          <div
            class={
              handleInvalid() || handleError()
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
              required
              minlength={3}
              value={cleanHandle()}
              disabled={claiming()}
              aria-invalid={
                handleInvalid() || Boolean(handleError()) || undefined
              }
              aria-describedby={
                handleError()
                  ? 'onboarding-handle-hint onboarding-handle-server-error'
                  : handleInvalid()
                    ? 'onboarding-handle-hint onboarding-handle-error'
                    : 'onboarding-handle-hint'
              }
              onInput={(event) => {
                setHandleError(undefined);
                const input = event.currentTarget;
                const value = normalizeMailboxHandle(input.value);
                if (input.value !== value) input.value = value;
                setHandle(value);
              }}
              class="obf-input min-w-0 flex-1 bg-transparent font-[Inter_Variable] text-[14px] leading-none font-normal not-italic text-ink placeholder:text-ink-placeholder focus:outline-none disabled:opacity-50"
            />
            <span
              translate="no"
              class="inline-flex h-11 shrink-0 select-none items-center rounded-xl border border-edge bg-surface px-3.5 font-[Inter_Variable] text-[14px] leading-none font-normal not-italic text-ink-extra-muted"
            >
              @rox.one
            </span>
          </div>
          <Show when={isAllowedHandle(cleanHandle())}>
            <div class="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-edge bg-surface-1/85 px-3.5 py-2.5 text-xs text-ink-muted">
              <span
                translate="no"
                class="rounded-md border border-edge-muted bg-surface-4 px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink"
              >
                @{cleanHandle()}
              </span>
              <span class="min-w-0 break-all">
                Почта{' '}
                <span class="font-medium text-ink">
                  {mailboxAddress(cleanHandle())}
                </span>{' '}
                и профиль{' '}
                <span class="font-medium text-ink">
                  rox.one/@{cleanHandle()}
                </span>
              </span>
            </div>
          </Show>
          <Show when={handleInvalid()}>
            <p
              id="onboarding-handle-error"
              role="alert"
              class="text-xs leading-relaxed text-failure-ink"
            >
              Используйте 3–32 строчные буквы, цифры, точки, подчёркивания или
              дефисы. Зарезервированные имена, точки в начале и в конце, а также
              двойные точки не допускаются.
            </p>
          </Show>
          <Show when={handleError()}>
            <p
              id="onboarding-handle-server-error"
              role="alert"
              class="text-xs leading-relaxed text-failure-ink"
            >
              {handleError()}
            </p>
          </Show>
        </div>
      </Show>
      <div class="mt-5">
        {props.action ?? (
          <ContinueButton
            label={claiming() ? 'Закрепляем имя…' : 'Начать'}
            disabled={!canContinue()}
            onClick={submit}
          />
        )}
      </div>
    </form>
  );
}

const teamName = (welcome: Welcome | undefined) =>
  welcome?.t === 'team' ? welcome.name : undefined;
