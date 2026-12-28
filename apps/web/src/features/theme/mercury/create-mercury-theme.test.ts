import Color from 'colorjs.io';
import { describe, expect, it } from 'vitest';
import {
  paletteTokens,
  type ThemeColorTokens,
  themeCharacters,
} from '../types/themeTypes';
import { createMercuryTheme } from './create-mercury-theme';
import { DEFAULT_MERCURY_SETTINGS, MERCURY_COLORS } from './settings';

const MODES = ['light', 'dark'] as const;
const CONTENT = [
  'content-0',
  'content-1',
  'content-2',
  'content-3',
  'content-4',
] as const;
/** The offered swatches, and picks far from them: pale, dark, bright, gray. */
const COLORS = {
  ...MERCURY_COLORS,
  white: '#ffffff',
  black: '#000000',
  gray: '#808080',
  yellow: '#ffe600',
  lime: '#7bff00',
  navy: '#001a40',
  rose: '#ffd6e0',
};
const STEPS = [0, 30, 100];
/** The tint of a pressed and of a selected row in index.css. */
const PRESSED = 0.06;
const SELECTED = 0.12;
/** Tokens store five decimals, and a screen shows 256 steps a channel. */
const ROUNDING = 0.02;

const srgb = (color: string) =>
  new Color(color).toGamut({ space: 'srgb' }).to('srgb');

const chroma = (color: string) => srgb(color).to('oklch').coords[1];

/** The opaque color a screen shows for `color` over `background`. */
function over(color: Color, background: Color, alpha = color.alpha): Color {
  const under = background.coords;
  const [r, g, b] = color.coords.map(
    (channel, index) => channel * alpha + under[index] * (1 - alpha)
  );
  return new Color('srgb', [r, g, b]);
}

type Pair = [name: string, text: string, background: Color, ratio: number];

/** Every text and icon on the backgrounds the app puts it on. */
function pairsOf(tokens: ThemeColorTokens): Pair[] {
  const rails = (['rail-top', 'rail-foot'] as const).map(
    (token) => [token, srgb(tokens[token] ?? '')] as const
  );
  const surfaces = [
    'surface-0',
    'surface-1',
    'surface-2',
    'view-sidebar',
    'card',
    'well',
  ] as const;
  const backgrounds: [string, Color][] = surfaces.flatMap((token) => {
    const surface = srgb(tokens[token] ?? '');
    const rested: [string, Color] = [token, surface];
    // A row lies on a pane, a side column, or a card, never on the page.
    if (token === 'surface-0' || token === 'surface-2') return [rested];
    return [
      rested,
      [
        `pressed on ${token}`,
        over(srgb(tokens['content-0']), surface, PRESSED),
      ],
      [`selected on ${token}`, over(srgb(tokens.accent), surface, SELECTED)],
    ];
  });
  return [
    ...backgrounds.flatMap(([name, background]) => [
      ...[...CONTENT, 'accent' as const].map(
        (token): Pair => [`${token} on ${name}`, tokens[token], background, 4.5]
      ),
      ...paletteTokens.map(
        (token): Pair => [`${token} on ${name}`, tokens[token], background, 3]
      ),
    ]),
    [
      'button label',
      tokens['button-primary-label'] ?? '',
      srgb(tokens['button-primary'] ?? ''),
      4.5,
    ],
    [
      'badge',
      tokens['rail-badge-ink'] ?? '',
      srgb(tokens['rail-badge'] ?? ''),
      4.5,
    ],
    ...rails.flatMap(([end, rail]): Pair[] => [
      [`rail item on ${end}`, tokens['rail-ink-muted'] ?? '', rail, 4.5],
      ...(['rail-hover', 'rail-pressed'] as const).map(
        (token): Pair => [
          `${token} on ${end}`,
          tokens['rail-ink-muted'] ?? '',
          over(srgb(tokens[token] ?? ''), rail),
          4.5,
        ]
      ),
      [
        `open rail item on ${end}`,
        tokens['rail-active-ink'] ?? '',
        over(srgb(tokens['rail-active'] ?? ''), rail),
        4.5,
      ],
    ]),
  ];
}

describe.each(MODES)('Mercury in %s mode', (mode) => {
  it.each(Object.entries(COLORS))(
    'stays readable with %s at any strength and transparency',
    (_, color) => {
      const looks = themeCharacters.flatMap((character) =>
        STEPS.map((strength) => ({ character, strength }))
      );
      const unreadable = looks.flatMap(({ character, strength }) =>
        STEPS.flatMap((transparency) => {
          const { colorTokens } = createMercuryTheme(mode, {
            ...DEFAULT_MERCURY_SETTINGS,
            character,
            color,
            strength,
            transparency,
          });
          return pairsOf(colorTokens)
            .map(([name, text, background, ratio]) => ({
              name: `${name}, ${character}, strength ${strength}, transparency ${transparency}`,
              contrast: srgb(text).contrast(background, 'WCAG21'),
              ratio,
            }))
            .filter(({ contrast, ratio }) => contrast < ratio - ROUNDING);
        })
      );
      expect(unreadable).toEqual([]);
    }
  );

  it('writes no tinted color as hex, whose hue Chromium drops in a mix', () => {
    const { colorTokens } = createMercuryTheme(mode, DEFAULT_MERCURY_SETTINGS);
    const tinted = Object.entries(colorTokens).filter(
      ([, value]) => value.startsWith('#') && chroma(value) > 0.0005
    );
    expect(tinted).toEqual([]);
  });

  it('keeps the page neutral at strength 0 and tints it with strength', () => {
    const [none, some, most] = STEPS.map((strength) =>
      chroma(
        createMercuryTheme(mode, { ...DEFAULT_MERCURY_SETTINGS, strength })
          .colorTokens['surface-0']
      )
    );
    expect(none).toBeLessThan(0.01);
    expect(some).toBeGreaterThan(none);
    expect(most).toBeGreaterThan(some);
  });
});
