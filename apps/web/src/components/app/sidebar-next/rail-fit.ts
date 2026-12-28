import type { LeftNavSpec } from './density-config';

/** Space above the first rail nav button (the nav's `pt-3`), at 100% scale. */
const RAIL_NAV_PADDING_TOP = 12;

/**
 * Most extension panels the rail shows. Equals `RAIL_PANEL_LIMIT` of the
 * manifest crate, which refuses to enable a fifth one; a profile enabled
 * before that limit keeps its extra panels in the zone's own overflow menu.
 */
export const RAIL_EXTENSION_LIMIT = 4;

/**
 * The extension zone of the rail: ordered by contribution key
 * (`<package id>/<panel id>`), the first {@link RAIL_EXTENSION_LIMIT} on the
 * rail, the rest in the zone's overflow menu. A package cannot pick its spot.
 */
export function railExtensionZone<T extends { key: string }>(
  rows: readonly T[]
): { rail: T[]; overflow: T[] } {
  const sorted = [...rows].sort((a, b) =>
    a.key < b.key ? -1 : a.key > b.key ? 1 : 0
  );
  return {
    rail: sorted.slice(0, RAIL_EXTENSION_LIMIT),
    overflow: sorted.slice(RAIL_EXTENSION_LIMIT),
  };
}

/**
 * Fits `count` section buttons in `available` px (at 100% scale) of rail
 * height. Buttons shrink down to the least size of their preset first, so a
 * low window still shows every section. The rail never shows a partial
 * button: `count` in the result is how many whole ones fit, and the rest go
 * to the More menu.
 */
export function fitRailSections(
  available: number,
  count: number,
  spec: LeftNavSpec
): { spec: LeftNavSpec; count: number } {
  const room = available - RAIL_NAV_PADDING_TOP;
  const heightFor = (itemSize: number, gap: number) =>
    count * itemSize + Math.max(0, count - 1) * gap;
  if (heightFor(spec.itemSize, spec.gap) <= room) return { spec, count };

  const gap = heightFor(spec.minItemSize, spec.gap) <= room ? spec.gap : 0;
  const itemSize = Math.max(
    spec.minItemSize,
    Math.floor((room - (count - 1) * gap) / count)
  );
  return {
    spec: { ...spec, itemSize, gap },
    count: Math.min(
      count,
      Math.max(0, Math.floor((room + gap) / (itemSize + gap)))
    ),
  };
}
