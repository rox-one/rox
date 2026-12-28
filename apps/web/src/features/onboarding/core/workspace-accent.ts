import { MERCURY_COLORS } from '@theme/mercury/settings';

/** The swatches are too pale for the app's buttons and links, so each one names
 *  the deeper color of its hue that the theme takes. */
export const WORKSPACE_ACCENTS = [
  { name: 'Pearl', color: '#e8e2db', themeColor: MERCURY_COLORS.graphite },
  { name: 'Lilac', color: '#b8a1ed', themeColor: MERCURY_COLORS.purple },
  { name: 'Coral', color: '#f77d67', themeColor: '#c9402c' },
  { name: 'Amber', color: '#f4c65c', themeColor: MERCURY_COLORS.orange },
  { name: 'Mint', color: '#65d8ac', themeColor: MERCURY_COLORS.green },
  { name: 'Sky', color: '#7abde5', themeColor: MERCURY_COLORS.blue },
] as const;

export type WorkspaceAccent = (typeof WORKSPACE_ACCENTS)[number];

const DEFAULT_WORKSPACE_ACCENT: WorkspaceAccent = WORKSPACE_ACCENTS[5];

export const workspaceAccentNamed = (name: string): WorkspaceAccent =>
  WORKSPACE_ACCENTS.find((accent) => accent.name === name) ??
  DEFAULT_WORKSPACE_ACCENT;

/** The theme's color for a swatch; a sign-up draft keeps only its fill. */
export const themeColorOf = (color: string): string =>
  WORKSPACE_ACCENTS.find((accent) => accent.color === color)?.themeColor ??
  color;
