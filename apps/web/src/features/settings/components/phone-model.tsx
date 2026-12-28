import { RoxMark } from '@core/component/RoxMark';
import { cn } from '@ui';
import { Show } from 'solid-js';

function ScreenRow(props: { class: string }) {
  return (
    <span class="flex items-center gap-2 rounded-lg border border-card-line bg-card-fill p-1.5">
      <span class="size-4 shrink-0 rounded-full bg-active" />
      <span class={cn('h-1.5 rounded-full bg-active', props.class)} />
    </span>
  );
}

/** A drawn phone with Rox on its screen. Decorative; the text beside says it. */
export function PhoneModel(props: { platform: 'ios' | 'android' }) {
  const isIphone = () => props.platform === 'ios';
  return (
    <div
      aria-hidden="true"
      class={cn(
        'relative h-72 w-36 shrink-0 border-4 border-ink/80 bg-ink/80 p-1 shadow-card',
        isIphone() ? 'rounded-[2.25rem]' : 'rounded-3xl'
      )}
    >
      <span
        class={cn(
          'absolute top-20 -right-1.5 w-1 rounded-r-sm bg-ink/80',
          isIphone() ? 'h-12' : 'h-8'
        )}
      />
      <Show when={isIphone()}>
        <span class="absolute top-16 -left-1.5 h-6 w-1 rounded-l-sm bg-ink/80" />
        <span class="absolute top-24 -left-1.5 h-9 w-1 rounded-l-sm bg-ink/80" />
      </Show>
      <div
        class={cn(
          'relative flex size-full flex-col overflow-hidden bg-panel',
          isIphone() ? 'rounded-[1.75rem]' : 'rounded-2xl'
        )}
      >
        <span
          class={cn(
            'absolute top-2 left-1/2 -translate-x-1/2 rounded-full bg-ink/80',
            isIphone() ? 'h-3.5 w-10' : 'size-2.5'
          )}
        />
        <div class="flex flex-1 flex-col items-center justify-center gap-2 bg-accent-bg pt-6">
          <RoxMark class="size-12 text-accent" />
          <span class="text-sm font-medium text-ink">Rox</span>
        </div>
        <div class="flex flex-col gap-2 p-2.5 pb-5">
          <ScreenRow class="w-3/4" />
          <ScreenRow class="w-1/2" />
          <ScreenRow class="w-2/3" />
        </div>
        <span
          class={cn(
            'absolute bottom-1.5 left-1/2 h-1 -translate-x-1/2 rounded-full bg-ink/60',
            isIphone() ? 'w-12' : 'w-8'
          )}
        />
      </div>
    </div>
  );
}
