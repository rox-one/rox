import { t } from '@app/lib/i18n';
import {
  StaticLexical,
  StaticMarkdownContext,
} from '@core/component/LexicalMarkdown/component/core/StaticMarkdown';
import { ExternalContent } from '@core/component/LexicalMarkdown/context/ExternalContentContext';
import type { RichText, TextGeometry, TextMeasurer } from '@rox-one/graphics';
import { textLayoutStyle } from '@rox-one/graphics/browser';
import { createSignal, ErrorBoundary, Show } from 'solid-js';
import { render } from 'solid-js/web';
import { plainRichText, validCanvasText } from '../core/text-codec';
import './text.css';

/** A press on a waiting picture loads it, so it doesn't start a drag. */
function keepPicturePress(event: PointerEvent) {
  if (
    event.target instanceof Element &&
    event.target.closest('[data-external-media]')
  )
    event.stopPropagation();
}

export function CanvasTextContent(props: { content: RichText }) {
  return (
    <div class="canvas-lexical-text" on:pointerdown={keepPicturePress}>
      <ErrorBoundary
        fallback={<span>{t('canvasEditor.unsupportedText')}</span>}
      >
        <Show
          when={validCanvasText(props.content)}
          fallback={<span>{t('canvasEditor.unsupportedText')}</span>}
        >
          <ExternalContent policy="on-press">
            <StaticLexical serializedState={props.content} />
          </ExternalContent>
        </Show>
      </ErrorBoundary>
    </div>
  );
}

/** Layout uses the same shared Lexical renderer as the visible canvas items. */
export function createCanvasTextMeasurer() {
  const element = document.createElement('div');
  element.className = 'graphics-rich-text';
  Object.assign(element.style, {
    position: 'fixed',
    left: '-100000px',
    top: '0',
    visibility: 'hidden',
    pointerEvents: 'none',
  });
  element.setAttribute('aria-hidden', 'true');
  document.body.append(element);
  const [content, setContent] = createSignal(plainRichText());
  const dispose = render(
    () => (
      <StaticMarkdownContext>
        <CanvasTextContent content={content()} />
      </StaticMarkdownContext>
    ),
    element
  );
  const measure: TextMeasurer = (geometry: TextGeometry) => {
    for (const [key, value] of Object.entries(textLayoutStyle(geometry)))
      element.style.setProperty(key, value);
    setContent(geometry.content);
    const rect = element.getBoundingClientRect();
    return {
      width: Math.max(1, rect.width, element.scrollWidth),
      height: Math.max(geometry.fontSize * 1.35, rect.height),
    };
  };
  return {
    measure,
    dispose: () => {
      dispose();
      element.remove();
    },
  };
}
