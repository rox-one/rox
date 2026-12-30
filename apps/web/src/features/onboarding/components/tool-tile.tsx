import { t } from '@app/lib/i18n';
import { ConnectorIcon } from '@core/connectors/ConnectorIcon';
import CheckIcon from '@icon/system/regular/check.svg';
import PlusIcon from '@icon/system/regular/plus.svg';
import { Skeleton } from '@ui/components/Skeleton';
import { Spinner } from '@ui/components/Spinner';
import { Show } from 'solid-js';
import { match } from 'ts-pattern';
import type { Tool, ToolConnectionState } from '../context/onboarding-context';

export function ToolTile(props: {
  tool: Tool;
  state: ToolConnectionState;
  busy: boolean;
  disabled: boolean;
  onConnect: () => void;
}) {
  const connected = () => props.state === 'connected';
  const label = () =>
    match(props.state)
      .with('connected', () => t('onboardingSteps.toolConnected'))
      .with('disabled', () => t('onboardingSteps.toolEnable'))
      .with('error', () => t('onboardingSteps.toolUnavailable'))
      .otherwise(() => t('onboardingSteps.toolIntegration'));
  const actionLabel = () => {
    const name = props.tool.name;
    if (connected()) return t('onboardingSteps.toolConnectedTo', { name });
    if (props.busy) return t('onboardingSteps.toolConnecting', { name });
    return props.state === 'disabled'
      ? t('onboardingSteps.toolEnableNamed', { name })
      : t('onboardingSteps.toolConnect', { name });
  };
  return (
    <button
      type="button"
      aria-label={actionLabel()}
      aria-busy={props.busy}
      disabled={props.disabled || props.busy || connected()}
      onClick={() => props.onConnect()}
      class="group flex min-w-0 flex-col items-center gap-3 rounded-2xl p-2 text-center outline-none transition-colors duration-150 not-disabled:hover:bg-ink/[0.03] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-default motion-reduce:transition-none"
    >
      <span
        class="onboarding-tool-icon relative flex size-20 items-center justify-center rounded-[22px] bg-ink/5 transition-[background-color,border-color,transform] duration-150 not-group-disabled:group-hover:scale-[1.03] not-group-disabled:group-hover:bg-ink/10 not-group-disabled:group-active:scale-[0.97] motion-reduce:transition-none"
        classList={{
          glass: !connected(),
          'border-2 border-success': connected(),
        }}
      >
        <ConnectorIcon
          appSlug={props.tool.slug}
          iconUrl={props.tool.iconUrl}
          class="size-7"
        />
        <span
          class="absolute -right-1 -bottom-1 flex size-7 items-center justify-center rounded-full border shadow-sm"
          classList={{
            'border-success bg-success text-ink ring-2 ring-surface':
              connected(),
            'border-edge bg-surface text-ink-muted': !connected(),
          }}
        >
          <Show
            when={!props.busy}
            fallback={<Spinner size="sm" decorative class="size-3.5" />}
          >
            <Show when={connected()} fallback={<PlusIcon class="size-3.5" />}>
              <CheckIcon class="size-3.5" />
            </Show>
          </Show>
        </span>
      </span>
      <span class="flex w-full flex-col gap-1">
        <span class="w-full break-words text-xs font-medium">
          {props.tool.name}
        </span>
        <Show
          when={props.state !== 'loading'}
          fallback={
            <Skeleton.Root
              label={t('onboardingSteps.toolChecking')}
              class="self-center"
            >
              <Skeleton.Line size="xs" width={56} class="text-[11px]" />
            </Skeleton.Root>
          }
        >
          <span class="text-[11px] font-normal text-ink-extra-muted">
            {label()}
          </span>
        </Show>
      </span>
    </button>
  );
}
