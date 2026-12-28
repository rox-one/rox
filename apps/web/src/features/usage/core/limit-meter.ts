/** How close a spend or a size is to its limit. */
export type LimitLevel = 'calm' | 'near' | 'reached';

/** The share of `limit` that `used` takes, from 0 to 100. */
export function limitPercent(used: number, limit: number): number {
  if (limit <= 0) return 100;
  return Math.min(100, Math.max(0, (used / limit) * 100));
}

export function limitLevel(percent: number, nearPercent: number): LimitLevel {
  if (percent >= 100) return 'reached';
  return percent >= nearPercent ? 'near' : 'calm';
}

/**
 * How many of `count` segments are lit. Something used always lights one, and
 * the last one waits for the limit itself, so the meter never overstates.
 */
export function litSegments(percent: number, count: number): number {
  if (percent <= 0) return 0;
  if (percent >= 100) return count;
  return Math.min(count - 1, Math.max(1, Math.round((percent / 100) * count)));
}
