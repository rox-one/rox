declare module 'virtual:macro-docs' {
  import type { Component } from 'solid-js';
  export interface DocPage {
    slug: string;
    href: string;
    title: string;
    /** The name in the menu and in the search. */
    navTitle: string;
    description: string;
    /** A name of `components/DocIcon.tsx`. */
    icon: string;
    /** The language of the text; a guide without a translation is in English. */
    lang: 'ru' | 'en';
  }
  export type DocNavigation =
    | string
    | { group: string; pages: DocNavigation[] };
  export const pages: DocPage[];
  export const navigation: DocNavigation[];
  type GuideLoaders = Record<
    string,
    () => Promise<{ default: Component<{ components: object }> }>
  >;
  export const loaders: GuideLoaders;
  /** The English texts of the guides that are shown in Russian. */
  export const originals: GuideLoaders;
}
declare module 'virtual:macro-search' {
  export const searchPages: import('./page-search').SearchPage[];
}
