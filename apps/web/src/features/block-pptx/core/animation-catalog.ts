/**
 * PowerPoint's animation galleries: the effects the engine writes, with
 * their names and effect options, and how outlines turn back into
 * `setAnimations` specs.
 */

import { type TranslationKey, t } from '@app/lib/i18n';
import type {
  AnimationClass,
  AnimationOutline,
  AnimationSpec,
} from '@core/pptx-engine/types';

export interface EffectOption {
  value: string;
  label: string;
}

export interface EffectInfo {
  class: AnimationClass;
  effect: string;
  label: string;
  /** Effect options; the first is the default. */
  options?: EffectOption[];
}

const opts = (...pairs: [string, TranslationKey][]): EffectOption[] =>
  pairs.map(([value, key]) => ({
    value,
    get label() {
      return t(key);
    },
  }));

const EDGES = opts(
  ['bottom', 'presentationEditor.fromBottomTitle'],
  ['bottomLeft', 'presentationEditor.fromBottomLeftTitle'],
  ['left', 'presentationEditor.fromLeftTitle'],
  ['topLeft', 'presentationEditor.fromTopLeftTitle'],
  ['top', 'presentationEditor.fromTopTitle'],
  ['topRight', 'presentationEditor.fromTopRightTitle'],
  ['right', 'presentationEditor.fromRightTitle'],
  ['bottomRight', 'presentationEditor.fromBottomRightTitle']
);
const EXIT_EDGES = opts(
  ['bottom', 'presentationEditor.toBottomTitle'],
  ['bottomLeft', 'presentationEditor.toBottomLeft'],
  ['left', 'presentationEditor.toLeftTitle'],
  ['topLeft', 'presentationEditor.toTopLeft'],
  ['top', 'presentationEditor.toTopTitle'],
  ['topRight', 'presentationEditor.toTopRight'],
  ['right', 'presentationEditor.toRightTitle'],
  ['bottomRight', 'presentationEditor.toBottomRight']
);
const WIPE = opts(
  ['bottom', 'presentationEditor.fromBottomTitle'],
  ['left', 'presentationEditor.fromLeftTitle'],
  ['right', 'presentationEditor.fromRightTitle'],
  ['top', 'presentationEditor.fromTopTitle']
);
const SPLIT = opts(
  ['verticalOut', 'presentationEditor.verticalOutTitle'],
  ['horizontalOut', 'presentationEditor.horizontalOutTitle'],
  ['verticalIn', 'presentationEditor.verticalInTitle'],
  ['horizontalIn', 'presentationEditor.horizontalInTitle']
);
const SHAPES = opts(
  ['circleOut', 'presentationEditor.circleOut'],
  ['circleIn', 'presentationEditor.circleIn'],
  ['boxOut', 'presentationEditor.boxOut'],
  ['boxIn', 'presentationEditor.boxIn'],
  ['diamondOut', 'presentationEditor.diamondOut'],
  ['diamondIn', 'presentationEditor.diamondIn'],
  ['plusOut', 'presentationEditor.plusOut'],
  ['plusIn', 'presentationEditor.plusIn']
);
const WHEEL = opts(
  ['spokes1', 'presentationEditor.oneSpoke'],
  ['spokes2', 'presentationEditor.twoSpokes'],
  ['spokes3', 'presentationEditor.threeSpokes'],
  ['spokes4', 'presentationEditor.fourSpokes'],
  ['spokes8', 'presentationEditor.eightSpokes']
);
const BARS = opts(
  ['horizontal', 'presentationEditor.horizontal'],
  ['vertical', 'presentationEditor.vertical']
);
const ZOOM = opts(
  ['objectCenter', 'presentationEditor.objectCenter'],
  ['slideCenter', 'presentationEditor.slideCenter']
);

export const EFFECTS: EffectInfo[] = [
  {
    class: 'entrance',
    effect: 'appear',
    get label() {
      return t('presentationEditor.appear');
    },
  },
  {
    class: 'entrance',
    effect: 'fade',
    get label() {
      return t('presentationEditor.fade');
    },
  },
  {
    class: 'entrance',
    effect: 'flyIn',
    get label() {
      return t('presentationEditor.flyIn');
    },
    options: EDGES,
  },
  {
    class: 'entrance',
    effect: 'floatIn',
    get label() {
      return t('presentationEditor.floatIn');
    },
    options: opts(
      ['up', 'presentationEditor.floatUp'],
      ['down', 'presentationEditor.floatDown']
    ),
  },
  {
    class: 'entrance',
    effect: 'split',
    get label() {
      return t('presentationEditor.split');
    },
    options: SPLIT,
  },
  {
    class: 'entrance',
    effect: 'wipe',
    get label() {
      return t('presentationEditor.wipe');
    },
    options: WIPE,
  },
  {
    class: 'entrance',
    effect: 'shape',
    get label() {
      return t('presentationEditor.shape');
    },
    options: SHAPES,
  },
  {
    class: 'entrance',
    effect: 'wheel',
    get label() {
      return t('presentationEditor.wheel');
    },
    options: WHEEL,
  },
  {
    class: 'entrance',
    effect: 'randomBars',
    get label() {
      return t('presentationEditor.randomBarsTitle');
    },
    options: BARS,
  },
  {
    class: 'entrance',
    effect: 'growTurn',
    get label() {
      return t('presentationEditor.growAndTurn');
    },
  },
  {
    class: 'entrance',
    effect: 'zoom',
    get label() {
      return t('presentationEditor.effectZoom');
    },
    options: ZOOM,
  },
  {
    class: 'entrance',
    effect: 'swivel',
    get label() {
      return t('presentationEditor.swivel');
    },
  },
  {
    class: 'entrance',
    effect: 'bounce',
    get label() {
      return t('presentationEditor.bounce');
    },
  },
  {
    class: 'emphasis',
    effect: 'pulse',
    get label() {
      return t('presentationEditor.pulse');
    },
  },
  {
    class: 'emphasis',
    effect: 'colorPulse',
    get label() {
      return t('presentationEditor.colorPulse');
    },
  },
  {
    class: 'emphasis',
    effect: 'teeter',
    get label() {
      return t('presentationEditor.teeter');
    },
  },
  {
    class: 'emphasis',
    effect: 'spin',
    get label() {
      return t('presentationEditor.spin');
    },
    options: opts(
      ['clockwise', 'presentationEditor.clockwise'],
      ['counterclockwise', 'presentationEditor.counterclockwise']
    ),
  },
  {
    class: 'emphasis',
    effect: 'growShrink',
    get label() {
      return t('presentationEditor.growShrink');
    },
  },
  {
    class: 'emphasis',
    effect: 'desaturate',
    get label() {
      return t('presentationEditor.desaturate');
    },
  },
  {
    class: 'emphasis',
    effect: 'darken',
    get label() {
      return t('presentationEditor.darken');
    },
  },
  {
    class: 'emphasis',
    effect: 'lighten',
    get label() {
      return t('presentationEditor.lighten');
    },
  },
  {
    class: 'emphasis',
    effect: 'transparency',
    get label() {
      return t('presentationEditor.transparency');
    },
  },
  {
    class: 'emphasis',
    effect: 'boldFlash',
    get label() {
      return t('presentationEditor.boldFlash');
    },
  },
  {
    class: 'emphasis',
    effect: 'wave',
    get label() {
      return t('presentationEditor.wave');
    },
  },
  {
    class: 'exit',
    effect: 'disappear',
    get label() {
      return t('presentationEditor.disappear');
    },
  },
  {
    class: 'exit',
    effect: 'fadeOut',
    get label() {
      return t('presentationEditor.fade');
    },
  },
  {
    class: 'exit',
    effect: 'flyOut',
    get label() {
      return t('presentationEditor.flyOut');
    },
    options: EXIT_EDGES,
  },
  {
    class: 'exit',
    effect: 'floatOut',
    get label() {
      return t('presentationEditor.floatOut');
    },
    options: opts(
      ['down', 'presentationEditor.floatDown'],
      ['up', 'presentationEditor.floatUp']
    ),
  },
  {
    class: 'exit',
    effect: 'split',
    get label() {
      return t('presentationEditor.split');
    },
    options: [SPLIT[2], SPLIT[3], SPLIT[0], SPLIT[1]],
  },
  {
    class: 'exit',
    effect: 'wipe',
    get label() {
      return t('presentationEditor.wipe');
    },
    options: WIPE,
  },
  {
    class: 'exit',
    effect: 'shape',
    get label() {
      return t('presentationEditor.shape');
    },
    options: [SHAPES[1], SHAPES[0], ...SHAPES.slice(2)],
  },
  {
    class: 'exit',
    effect: 'wheel',
    get label() {
      return t('presentationEditor.wheel');
    },
    options: WHEEL,
  },
  {
    class: 'exit',
    effect: 'randomBars',
    get label() {
      return t('presentationEditor.randomBarsTitle');
    },
    options: BARS,
  },
  {
    class: 'exit',
    effect: 'shrinkTurn',
    get label() {
      return t('presentationEditor.shrinkAndTurn');
    },
  },
  {
    class: 'exit',
    effect: 'zoom',
    get label() {
      return t('presentationEditor.effectZoom');
    },
    options: ZOOM,
  },
  {
    class: 'exit',
    effect: 'swivel',
    get label() {
      return t('presentationEditor.swivel');
    },
  },
  {
    class: 'exit',
    effect: 'bounce',
    get label() {
      return t('presentationEditor.bounce');
    },
  },
  {
    class: 'path',
    effect: 'path',
    get label() {
      return t('presentationEditor.lines');
    },
    options: opts(
      ['down', 'presentationEditor.down'],
      ['left', 'presentationEditor.pathLeft'],
      ['right', 'presentationEditor.pathRight'],
      ['up', 'presentationEditor.up']
    ),
  },
];

export const CLASS_LABELS: Record<string, TranslationKey> = {
  entrance: 'presentationEditor.entrance',
  emphasis: 'presentationEditor.emphasis',
  exit: 'presentationEditor.exit',
  path: 'presentationEditor.motionPaths',
};

/** The gallery entry of an animation, if the engine writes it. */
export function effectInfo(
  cls: string,
  effect: string
): EffectInfo | undefined {
  return EFFECTS.find((e) => e.class === cls && e.effect === effect);
}

/** A readable name for any animation, gallery or not. */
export function effectLabel(a: Pick<AnimationOutline, 'class' | 'effect'>) {
  return (
    effectInfo(a.class, a.effect)?.label ??
    a.effect
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replace(/^./, (c) => c.toUpperCase())
  );
}

/** An outline animation as a spec that keeps it as it is. */
export function specOf(a: AnimationOutline): AnimationSpec {
  return {
    shapeId: a.shapeId,
    class: a.class,
    effect: a.effect,
    start: a.start,
    durationMs: a.durationMs > 0 ? a.durationMs : undefined,
    delayMs: a.delayMs,
    direction: a.direction,
    paragraph: a.paragraph,
    repeat: a.repeat,
    path: a.path,
  };
}

/**
 * The click step numbers PowerPoint shows beside each animation: the
 * number of the click that starts it (0 for ones playing as the slide
 * appears).
 */
export function clickNumbers(animations: AnimationOutline[]): number[] {
  let click = 0;
  return animations.map((a) => {
    if (a.start === 'onClick') click++;
    return click;
  });
}
