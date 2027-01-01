import type { Component, JSX } from 'solid-js';
import type { HomeWidgetKey, PluginWidgetId } from './types';

/** A panel of a plugin the person has switched on. */
export type HomePlugin = {
  id: PluginWidgetId;
  title: string;
  /** The plugin the panel belongs to. */
  source: string;
  icon: Component<JSX.SvgSVGAttributes<SVGSVGElement>>;
};

/** The plugin panels Home can show, and how it shows one. */
export type HomePlugins = {
  list: () => readonly HomePlugin[];
  render: (id: PluginWidgetId) => JSX.Element;
  openCatalog: () => void;
};

/**
 * The id a layout keeps for the panel `<package id>/<panel id>`. The server
 * takes lower-case letters, digits and dashes only.
 */
export const pluginWidgetId = (panelKey: string): PluginWidgetId =>
  `ext-${panelKey.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

export const isPluginWidget = (id: HomeWidgetKey): id is PluginWidgetId =>
  id.startsWith('ext-');
