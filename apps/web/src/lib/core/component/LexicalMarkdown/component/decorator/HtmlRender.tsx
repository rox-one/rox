import { t } from '@app/lib/i18n';
import {
  applySenderColorScheme,
  hasLayoutTable,
  processEmailColors,
} from '@core/email';
import { isStaticFileUrl } from '@core/util/externalMedia';
import { interceptMailtoLinks } from '@core/util/interceptMailtoLinks';
import ImageIcon from '@icon/system/regular/image.svg';
import { sanitizeEmailHtml } from '@rox-one/email-renderer';
import type { HtmlRenderDecoratorProps } from '@rox-one/lexical-core/nodes/HtmlRenderNode';
import { Button } from '@ui';
import {
  type Component,
  createEffect,
  createMemo,
  createSignal,
  onMount,
  Show,
  untrack,
} from 'solid-js';
import { Portal } from 'solid-js/web';
import { createEmailTheme } from '../../../../../../features/email-message/theme';
import { useAgentContent } from '../../context/AgentContentContext';

export const HtmlRender: Component<HtmlRenderDecoratorProps> = (props) => {
  const theme = createEmailTheme();
  let marker: HTMLDivElement | undefined;
  const [shadowContainer, setShadowContainer] = createSignal<HTMLElement>();
  const [content, setContent] = createSignal<HTMLDivElement>();
  // Memoized: theme changes re-run the effect below, not the parse.
  const allowedHtml = createMemo(() => sanitizeEmailHtml(props.html));
  // Pictures in HTML someone else wrote wait for a press.
  const agentContent = useAgentContent();
  const heldHtml = createMemo(() => {
    if (!agentContent?.writtenByAgent(props.key, { html: props.html })) return;
    const held = sanitizeEmailHtml(props.html, {
      remote: 'block',
      ownUrl: isStaticFileUrl,
    });
    return held === allowedHtml() ? undefined : held;
  });
  const waits = () =>
    heldHtml() !== undefined && !agentContent?.pressed.has(props.html);
  const safeHtml = createMemo(() =>
    waits() ? (heldHtml() ?? '') : allowedHtml()
  );

  onMount(() => {
    const host = marker?.parentElement;
    if (!host) {
      return;
    }

    const shadowRoot = host.shadowRoot ?? host.attachShadow({ mode: 'open' });

    // Base style mirroring the email message view's shadow root
    if (!shadowRoot.querySelector('style')) {
      const styleEl = document.createElement('style');
      styleEl.textContent =
        'img{max-width:100% !important;height:auto !important;}' +
        'blockquote{margin-block:0.75em!important;margin-inline-start:1.5em!important;margin-inline-end:0!important;max-width:100%!important;box-sizing:border-box;}';
      shadowRoot.appendChild(styleEl);
    }

    if (!shadowRoot.querySelector('slot[name="controls"]')) {
      const controls = document.createElement('slot');
      controls.name = 'controls';
      shadowRoot.appendChild(controls);
    }

    // Ensure a stable container for portal mounting
    let container = shadowRoot.querySelector<HTMLDivElement>(
      '[data-html-render-container]'
    );
    if (!container) {
      container = document.createElement('div');
      container.setAttribute('data-html-render-container', 'true');
      shadowRoot.appendChild(container);
    }
    setShadowContainer(container);
  });

  // Match the message view's rendering: strip light backgrounds and adapt
  // text colors to the theme (or force a white panel for table-layout emails).
  // Display-only — the node's raw html is what exportDOM sends.
  createEffect(() => {
    const colors = theme();
    const el = content();
    if (!el) return;
    // Reset to the sanitized html so recoloring never compounds
    el.innerHTML = safeHtml();
    // Raw mailto: anchors open the in-app composer instead of the OS mail client
    interceptMailtoLinks(el);
    const adapt = applySenderColorScheme(
      el,
      colors,
      props.adaptColors ?? !hasLayoutTable(el)
    );
    queueMicrotask(() => {
      untrack(() => {
        if (!el.isConnected) return;
        if (adapt) {
          el.style.removeProperty('background-color');
          el.style.removeProperty('color');
          processEmailColors(el, colors);
        } else {
          el.style.setProperty('background-color', 'white', 'important');
          // Some emails don't set a color, so force black for readability
          // against the forced white background
          el.style.setProperty('color', 'black');
        }
      });
    });
  });

  return (
    <>
      <div ref={marker} style={{ display: 'contents' }} />
      <Show when={waits()}>
        {/* The shadow root shows only what its slots name. */}
        <div slot="controls">
          <Button
            data-external-media="html"
            variant="secondary"
            size="sm"
            class="my-1 max-w-full"
            // Native: an editor's shell stops clicks before Solid's delegated ones.
            on:click={(event: MouseEvent) => {
              event.preventDefault();
              event.stopPropagation();
              agentContent?.pressed.set(props.html, true);
            }}
          >
            <ImageIcon class="size-3.5 shrink-0" />
            <span class="truncate">{t('markdownImage.loadImages')}</span>
          </Button>
        </div>
      </Show>
      <Portal mount={shadowContainer()}>
        {/* contain: floats/positioned content in email HTML must size and
            paint within this node, not over siblings below the editor */}
        <div
          ref={setContent}
          data-html-render="true"
          style={{ contain: 'layout' }}
        />
      </Portal>
    </>
  );
};
