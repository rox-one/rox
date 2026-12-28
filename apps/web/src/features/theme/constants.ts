import { DEFAULT_THEMES, ROX_EXTENDED_THEMES } from './themes';

type DefaultTheme = (typeof DEFAULT_THEMES)[number]['id'];

/** What a browser with no theme settings starts with. */
export const DEFAULT_LIGHT_THEME: DefaultTheme = 'rox-mercury-light';
export const DEFAULT_DARK_THEME: DefaultTheme = 'rox-mercury-dark';
/** For browsers whose theme settings are older than the stored starting themes,
 *  for the website's sign-in dialog, and in place of a theme that cannot be
 *  shown. */
export const NEUTRAL_LIGHT_THEME: DefaultTheme = 'Macro Light';
export const NEUTRAL_DARK_THEME: DefaultTheme = 'Macro Dark';

export { DEFAULT_THEMES, ROX_EXTENDED_THEMES };
