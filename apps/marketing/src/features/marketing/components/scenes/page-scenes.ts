import type { Component } from 'solid-js';
import { CodeScene } from './CodeScene';
import { ConnectScene } from './ConnectScene';
import { FormScene } from './FormScene';
import { ReviewScene } from './ReviewScene';
import { SkillScene } from './SkillScene';
import { SnippetScene } from './SnippetScene';
import type { PageSceneId } from './scene-ids';
import { WeekScene } from './WeekScene';
import './page-scenes.css';

export const PAGE_SCENES: Record<PageSceneId, Component> = {
  code: CodeScene,
  connect: ConnectScene,
  form: FormScene,
  review: ReviewScene,
  skill: SkillScene,
  snippet: SnippetScene,
  week: WeekScene,
};
