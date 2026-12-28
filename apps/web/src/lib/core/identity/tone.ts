import type { Tone } from './signature';

// Oklch, so a change between two hues passes through the colors between them
// and never through gray. Canvas, exported files and the native packs need the
// result as hex; components leave the same mix to CSS.
function toOklch(color: string) {
  const hex = color.length === 4 ? color.replace(/[^#]/g, '$&$&') : color;
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const q = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    Math.hypot(a, q),
    Math.atan2(q, a),
  ];
}

function toHex(l: number, c: number, h: number) {
  const a = c * Math.cos(h);
  const b = c * Math.sin(h);
  const x = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const y = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const z = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const channel = (v: number) => {
    const k = Math.min(1, Math.max(0, v));
    const e = k <= 0.0031308 ? 12.92 * k : 1.055 * k ** (1 / 2.4) - 0.055;
    return Math.round(e * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${channel(4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z)}${channel(-1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z)}${channel(-0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z)}`;
}

/** The letter's color as hex. */
export function toneHex(tones: readonly string[], { from, to, mix }: Tone) {
  if (mix <= 0 || tones[from] === tones[to]) return tones[from];
  if (mix >= 1) return tones[to];
  const a = toOklch(tones[from]);
  const b = toOklch(tones[to]);
  const turn = ((b[2] - a[2] + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
  return toHex(
    a[0] + (b[0] - a[0]) * mix,
    a[1] + (b[1] - a[1]) * mix,
    a[2] + turn * mix
  );
}

/** The same color for tones that are CSS variables. */
export function toneCss(tones: readonly string[], { from, to, mix }: Tone) {
  if (mix <= 0) return tones[from];
  if (mix >= 1) return tones[to];
  const share = Math.round(mix * 1000) / 10;
  return `color-mix(in oklch, ${tones[from]}, ${tones[to]} ${share}%)`;
}
