import { makePersisted } from '@solid-primitives/storage';
import { createSignal } from 'solid-js';
import { isMaterial, type Material } from './finish';
import { type Flow, readFlow } from './flow';

/** 'theme' takes the colors of the current theme, see `markFinish`. */
export type MarkChoice = Material | 'theme';

export const [markChoice, setMarkChoice] = makePersisted(
  createSignal<MarkChoice>('theme'),
  {
    name: 'rox-mark-material',
    deserialize(value) {
      try {
        const found: unknown = JSON.parse(value);
        return isMaterial(found) ? found : 'theme';
      } catch {
        return 'theme';
      }
    },
  }
);

/** For the Dock, widgets, notification images and exported files, which hold
 * only the three installed materials. */
export function markMaterial(): Material {
  const choice = markChoice();
  return choice === 'theme' ? 'clear' : choice;
}
export const [reflections, setReflections] = makePersisted(createSignal(true), {
  name: 'rox-mark-reflections',
  deserialize: (value) => value !== 'false',
});

export const [loadingFlow, setLoadingFlow] = makePersisted(
  createSignal<Flow>(),
  {
    name: 'rox-loading-flow',
    deserialize: readFlow,
  }
);
