import { type TranslationKey, t } from '@app/lib/i18n';
/**
 * The layouts a new slide can start from. Each is plain slide markup: the
 * deck's own style sets its type, and the layout only arranges the boxes, so a
 * slide added to an imported deck looks like the rest of it.
 */
export const SLIDE_LAYOUTS = [
  'title',
  'title-content',
  'section',
  'two-columns',
  'quote',
  'big-number',
  'blank',
] as const;
export type SlideLayout = (typeof SLIDE_LAYOUTS)[number];

export const SLIDE_LAYOUT_LABELS: Record<SlideLayout, TranslationKey> = {
  title: 'canvasEditor.layoutTitle',
  'title-content': 'canvasEditor.layoutTitleText',
  section: 'canvasEditor.layoutSection',
  'two-columns': 'canvasEditor.layoutTwoColumns',
  quote: 'canvasEditor.layoutQuote',
  'big-number': 'canvasEditor.layoutBigNumber',
  blank: 'canvasEditor.layoutBlank',
};

const PADDED = 'padding: 120px 160px; display: flex; flex-direction: column';

/**
 * The words are placeholders to type over, saved in the language of the person
 * who adds the slide.
 */
const layoutBodies = (): Record<
  SlideLayout,
  { style: string; body: string }
> => ({
  title: {
    style: `${PADDED}; justify-content: center; gap: 40px`,
    body: `
  <h1>${t('canvasEditor.slideTitleText')}</h1>
  <p>${t('canvasEditor.slideTitleHint')}</p>`,
  },
  'title-content': {
    style: `${PADDED}; gap: 56px`,
    body: `
  <h2>${t('canvasEditor.slideHeading')}</h2>
  <ul style="margin: 0; padding-left: 1.2em; display: flex; flex-direction: column; gap: 24px">
    <li>${t('canvasEditor.slidePoint1')}</li>
    <li>${t('canvasEditor.slidePoint2')}</li>
    <li>${t('canvasEditor.slidePoint3')}</li>
  </ul>`,
  },
  section: {
    style: `${PADDED}; justify-content: flex-end; gap: 24px`,
    body: `
  <p style="opacity: 0.6">01</p>
  <h1>${t('canvasEditor.slideSection')}</h1>`,
  },
  'two-columns': {
    style: `${PADDED}; gap: 64px`,
    body: `
  <h2>${t('canvasEditor.slideHeading')}</h2>
  <div style="display: flex; gap: 96px">
    <div style="flex: 1; display: flex; flex-direction: column; gap: 20px">
      <h3>${t('canvasEditor.slideColumn1')}</h3>
      <p>${t('canvasEditor.slideColumn1Text')}</p>
    </div>
    <div style="flex: 1; display: flex; flex-direction: column; gap: 20px">
      <h3>${t('canvasEditor.slideColumn2')}</h3>
      <p>${t('canvasEditor.slideColumn2Text')}</p>
    </div>
  </div>`,
  },
  quote: {
    style: `${PADDED}; justify-content: center; gap: 48px`,
    body: `
  <h2 style="font-weight: 500">${t('canvasEditor.slideQuote')}</h2>
  <p style="opacity: 0.6">${t('canvasEditor.slideQuoteAuthor')}</p>`,
  },
  'big-number': {
    style: `${PADDED}; justify-content: center; gap: 24px`,
    body: `
  <h1 style="font-size: 240px; line-height: 1">42%</h1>
  <p>${t('canvasEditor.slideNumberText')}</p>`,
  },
  blank: { style: '', body: '' },
});

/** A new slide's markup in a layout, under its own id. */
export function slideLayoutHtml(layout: SlideLayout, id: string): string {
  const { style, body } = layoutBodies()[layout];
  const styled = style ? ` style="${style}"` : '';
  return `<section id="${id}"${styled}>${body}${body ? '\n' : ''}</section>`;
}
