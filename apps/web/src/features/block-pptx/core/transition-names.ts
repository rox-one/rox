/** The slide transitions the Transitions tab offers, in PowerPoint's order. */

import { t } from '@app/lib/i18n';
import type { TransitionKind } from '@core/pptx-engine/types';

export const TRANSITIONS: { kind: TransitionKind; label: string }[] = [
  {
    kind: 'none',
    get label() {
      return t('presentationEditor.none');
    },
  },
  {
    kind: 'morph',
    get label() {
      return t('presentationEditor.morph');
    },
  },
  {
    kind: 'fade',
    get label() {
      return t('presentationEditor.transitionFade');
    },
  },
  {
    kind: 'push',
    get label() {
      return t('presentationEditor.push');
    },
  },
  {
    kind: 'wipe',
    get label() {
      return t('presentationEditor.transitionWipe');
    },
  },
  {
    kind: 'split',
    get label() {
      return t('presentationEditor.transitionSplit');
    },
  },
  {
    kind: 'reveal',
    get label() {
      return t('presentationEditor.reveal');
    },
  },
  {
    kind: 'cut',
    get label() {
      return t('presentationEditor.transitionCut');
    },
  },
  {
    kind: 'randomBar',
    get label() {
      return t('presentationEditor.randomBars');
    },
  },
  {
    kind: 'shape',
    get label() {
      return t('presentationEditor.transitionShape');
    },
  },
  {
    kind: 'uncover',
    get label() {
      return t('presentationEditor.uncover');
    },
  },
  {
    kind: 'cover',
    get label() {
      return t('presentationEditor.cover');
    },
  },
  {
    kind: 'zoom',
    get label() {
      return t('presentationEditor.transitionZoom');
    },
  },
  {
    kind: 'flash',
    get label() {
      return t('presentationEditor.flash');
    },
  },
  {
    kind: 'dissolve',
    get label() {
      return t('presentationEditor.dissolve');
    },
  },
];

/** A transition's name; one the tab does not offer keeps the file's own. */
export const transitionName = (kind: string) =>
  TRANSITIONS.find((transition) => transition.kind === kind)?.label ?? kind;
