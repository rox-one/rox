import { t } from '@app/lib/i18n';
import { MobileDrawer } from '@components/app/mobile/MobileDrawer';
import { isMobile } from '@core/mobile/isMobile';
import { virtualKeyboardVisible } from '@core/mobile/virtualKeyboard';
import XIcon from '@icon/system/regular/x.svg';
import { createElementSize } from '@solid-primitives/resize-observer';
import { Button, cn } from '@ui';
import {
  createEffect,
  createSignal,
  createUniqueId,
  type JSX,
  on,
  onCleanup,
  Show,
} from 'solid-js';

/**
 * The people on the call above its chat, both always in view. Keep the desktop
 * panel attached while its reserved column changes size.
 */
export function CallChatPanel(props: {
  id: string;
  animateEntrance?: boolean;
  open: boolean;
  onClose: () => void;
  /** Without a chat the roster takes the whole panel. */
  chatAvailable: boolean;
  participantCount: number;
  participants: JSX.Element;
  children: JSX.Element;
  sidebarMount?: HTMLElement;
  overlayMount?: HTMLElement;
  returnFocus?: HTMLButtonElement;
  /** The viewer focused or pressed something inside the panel. */
  onInteract?: () => void;
}) {
  const sidebarSize = createElementSize(() => props.sidebarMount);
  const [sidebarBody, setSidebarBody] = createSignal<HTMLDivElement>();
  const [sheetBody, setSheetBody] = createSignal<HTMLDivElement>();
  const participantsHeadingId = createUniqueId();
  // The phone keyboard leaves too little of the sheet for both.
  const rosterHidden = () =>
    isMobile() && props.chatAvailable && virtualKeyboardVisible();
  const sheetOpen = () => isMobile() && props.open;
  const sheetId = () => (isMobile() ? props.id : `${props.id}-sheet`);
  let aside!: HTMLElement;
  let body!: HTMLDivElement;
  const closeOnEscape = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    event.preventDefault();
    event.stopPropagation();
    props.onClose();
  };

  createEffect(
    on(
      [isMobile, sidebarBody, sheetBody, () => props.overlayMount],
      ([mobile, sidebar, sheet, overlayMount]) => {
        const target = overlayMount;
        if (target && aside.parentElement !== target) target.appendChild(aside);
        const content = mobile ? sheet : sidebar;
        if (content && body.parentElement !== content)
          content.appendChild(body);
      }
    )
  );
  onCleanup(() => {
    aside.remove();
    body.remove();
  });

  const dockStyle = () => {
    if (!props.sidebarMount) return undefined;
    return {
      left: 'auto',
      right: '0px',
      top: '8px',
      bottom: '8px',
      width: `${sidebarSize.width ?? 0}px`,
    };
  };
  return (
    <MobileDrawer
      open={sheetOpen()}
      dialogId={sheetId()}
      finalFocusEl={props.returnFocus}
      restoreFocus
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
    >
      <aside
        ref={aside}
        id={isMobile() ? undefined : props.id}
        aria-label={t('calls.panel')}
        hidden={isMobile() || !props.open}
        inert={isMobile() || !props.open}
        class="absolute inset-3 z-30 w-auto min-h-0 flex-col overflow-hidden rounded-2xl bg-surface-2 shadow-xl @min-[800px]/call:shadow-none light-mode:@min-[800px]/call:shadow-lg transition-[opacity,translate,display] transition-discrete duration-200 ease-out motion-reduce:transition-none"
        style={dockStyle()}
        classList={{
          flex: !isMobile() && props.open,
          'opacity-0 translate-x-3 pointer-events-none': !props.open,
          'starting:opacity-0 starting:translate-x-3':
            props.animateEntrance !== false,
        }}
      >
        <div ref={setSidebarBody} class="flex min-h-0 flex-1 flex-col" />
      </aside>
      <MobileDrawer.Portal forceMount>
        <MobileDrawer.Overlay />
        <MobileDrawer.Content
          forceMount
          aria-hidden={!sheetOpen()}
          inert={!sheetOpen()}
          targetHeight={65}
          class="data-closed:hidden motion-reduce:duration-0!"
        >
          <MobileDrawer.Handle />
          <MobileDrawer.Title class="sr-only">
            {t('calls.panel')}
          </MobileDrawer.Title>
          <MobileDrawer.ScrollBody ref={setSheetBody} class="overflow-hidden" />
        </MobileDrawer.Content>
      </MobileDrawer.Portal>
      <div
        ref={body}
        class="flex min-h-0 flex-1 flex-col"
        onKeyDown={closeOnEscape}
        onFocusIn={() => props.onInteract?.()}
        onPointerDown={() => props.onInteract?.()}
      >
        {/* The roster and the chat share the panel 1:3. */}
        <section
          aria-labelledby={participantsHeadingId}
          hidden={rosterHidden()}
          class={cn(
            'flex min-h-28 flex-1 flex-col',
            props.chatAvailable && 'border-b border-edge-muted',
            rosterHidden() && 'hidden'
          )}
        >
          <div class="flex h-12 shrink-0 items-center justify-between gap-2 px-4">
            <h3
              id={participantsHeadingId}
              class="min-w-0 truncate text-sm font-medium text-ink"
            >
              {t('calls.participantsCount', { count: props.participantCount })}
            </h3>
            <Show when={!isMobile()}>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t('calls.closePanel')}
                tooltip={t('calls.closePanel')}
                onClick={props.onClose}
              >
                <XIcon class="size-4" />
              </Button>
            </Show>
          </div>
          <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-1 pb-2">
            {props.participants}
          </div>
        </section>
        <section
          aria-label={t('calls.chat')}
          hidden={!props.chatAvailable}
          class={cn(
            'flex min-h-0 flex-3 flex-col',
            !props.chatAvailable && 'hidden'
          )}
        >
          {props.children}
        </section>
      </div>
    </MobileDrawer>
  );
}
