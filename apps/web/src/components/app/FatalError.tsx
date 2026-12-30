import { t } from '@app/lib/i18n';
import ResetIcon from '@icon/system/regular/arrow-clockwise.svg';
import HomeIcon from '@icon/system/regular/house.svg';
import { Telemetry } from '@rox-one/observability';
import { Button, Dialog, Surface } from '@ui';
import { Show } from 'solid-js';

interface FatalErrorProps {
  error?: Error;
  reset?: () => void;
}

export function FatalError(props: FatalErrorProps) {
  Telemetry.error(props.error || 'Unknown error', {
    url: window.location.href,
  });

  return (
    <Dialog open position="center" class="w-120">
      <Surface depth={2} class="rounded-xl bg-surface">
        <div class="p-6 sm:p-8 font-sans">
          <div class="text-center">
            <h1 class="text-ink text-lg/7 font-semibold mb-4">
              {t('common.fatalError')}
            </h1>

            <Show when={props.error} keyed>
              {(error) => (
                <div class="mb-6 p-3 bg-failure-bg border border-edge rounded text-left">
                  <p class="text-sm text-failure-ink font-mono break-all">
                    {error.message || error.toString()}
                  </p>
                </div>
              )}
            </Show>

            <p class="text-ink-muted text-sm mb-6">
              {t('common.fatalErrorHint')}
            </p>

            <div class="flex flex-row gap-3 justify-center">
              <Button
                variant="secondary"
                onClick={() => {
                  window.location.href = window.location.origin + '/app';
                }}
              >
                <HomeIcon class="size-4" /> {t('nav.home')}
              </Button>
              <Button variant="secondary" onClick={props.reset}>
                <ResetIcon class="size-4" /> {t('common.retry')}
              </Button>
            </div>
          </div>
        </div>
      </Surface>
    </Dialog>
  );
}
