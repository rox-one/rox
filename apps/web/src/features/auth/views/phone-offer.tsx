import type { SignedInDeviceSource } from '@app/features/device-sign-in/context/device-sign-in-source';
import { DeviceLinkCode } from '@app/features/device-sign-in/views/device-link-code';
import { t } from '@app/lib/i18n';
import { createSignal } from 'solid-js';
import { AuthButton } from '../components/form-fields';

/** Right after a new passkey: signs the phone in too, by QR code. */
export function PhoneOffer(props: {
  source: SignedInDeviceSource;
  leaving: boolean;
  onLeave: () => void;
}) {
  const [connected, setConnected] = createSignal(false);
  return (
    <div class="flex flex-col gap-4 font-['Inter',sans-serif] not-italic">
      <div class="text-center">
        <h2 class="text-[17px] font-normal tracking-[-0.015em] text-ink">
          {t('deviceSignIn.offerTitle')}
        </h2>
        <p class="mt-1.5 text-[13px] font-light leading-relaxed text-ink-muted">
          {t('deviceSignIn.offerBody')}
        </p>
      </div>
      <DeviceLinkCode
        source={props.source}
        onUnavailable={props.onLeave}
        onConnected={() => setConnected(true)}
      />
      <AuthButton
        variant={connected() ? 'primary' : 'secondary'}
        disabled={props.leaving}
        onClick={props.onLeave}
      >
        {connected()
          ? t('deviceSignIn.offerContinue')
          : t('deviceSignIn.offerLater')}
      </AuthButton>
      <p class="text-center text-[12.5px] font-light leading-relaxed text-ink-muted">
        {t('deviceSignIn.offerHint')}
      </p>
    </div>
  );
}
