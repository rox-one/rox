import { ThisDeviceCode } from '@app/features/device-sign-in/components/this-device-code';
import type { DeviceApprovalState } from '@app/features/device-sign-in/primitives/device-approval';
import { t } from '@app/lib/i18n';
import ArrowLeft from '@icon/system/regular/arrow-left.svg';
import { Match, Show, Switch } from 'solid-js';
import { AuthButton, FormError } from './form-fields';

/**
 * After a right emailed code: the person confirms on a signed-in device. The
 * passkey stays as the other way, for a device that has it.
 */
export function DeviceApprovalForm(props: {
  state: DeviceApprovalState;
  /** The other way in, where this device has one. */
  alternative?: { label: string; busy: boolean; onStart: () => void };
  error?: string;
  onBack: () => void;
}) {
  const matchCode = () =>
    props.state.t === 'waiting' ? props.state.matchCode : undefined;
  return (
    <div class="ph-no-capture flex flex-col gap-3.5 font-['Inter',sans-serif] not-italic">
      <div class="rounded-2xl border border-edge/80 bg-surface/75 px-5 py-6 text-center shadow-[0_8px_24px_-16px_rgba(35,43,53,0.18)] backdrop-blur-sm">
        <h2 class="text-[17px] font-normal tracking-[-0.015em] text-ink">
          {t('deviceSignIn.waitTitle')}
        </h2>
        <Switch>
          <Match when={matchCode()}>
            {(code) => (
              <>
                <p class="mt-1.5 text-[13px] font-light leading-relaxed text-ink-muted">
                  {t('deviceSignIn.waitBody')}
                </p>
                <div class="mt-5">
                  <ThisDeviceCode value={code()} />
                </div>
                <p
                  role="status"
                  class="mt-2 text-[12.5px] font-light text-ink-muted"
                >
                  {t('deviceSignIn.waitCompare')}
                </p>
              </>
            )}
          </Match>
          <Match when={true}>
            <p
              role="status"
              class="mt-1.5 text-[13px] font-light leading-relaxed text-ink-muted"
            >
              {endedText(props.state)}
            </p>
          </Match>
        </Switch>
      </div>
      <FormError message={props.error} />
      <Show when={props.alternative}>
        {(alternative) => (
          <AuthButton
            variant="secondary"
            disabled={alternative().busy}
            onClick={() => alternative().onStart()}
            class="text-sm"
          >
            {alternative().label}
          </AuthButton>
        )}
      </Show>
      <AuthButton variant="ghost" onClick={props.onBack} class="text-sm">
        <ArrowLeft class="size-4 shrink-0" aria-hidden="true" />
        <span>{t('deviceSignIn.back')}</span>
      </AuthButton>
    </div>
  );
}

function endedText(state: DeviceApprovalState): string {
  if (state.t === 'declined') return t('deviceSignIn.waitDeclined');
  if (state.t === 'expired') return t('deviceSignIn.waitExpired');
  return t('deviceSignIn.signingIn');
}
