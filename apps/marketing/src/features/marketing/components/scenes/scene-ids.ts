import type { ModuleId } from '../../core/modules';

/** Scenes that only the product pages show; the home page never loads them. */
const PAGE_SCENE_IDS = [
  'code',
  'connect',
  'form',
  'review',
  'skill',
  'snippet',
  'week',
] as const;

export type PageSceneId = (typeof PAGE_SCENE_IDS)[number];
export type SceneId = ModuleId | PageSceneId;

export const isPageScene = (id: SceneId): id is PageSceneId =>
  PAGE_SCENE_IDS.some((item) => item === id);
