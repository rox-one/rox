import type { Consumption } from '@service-auth/generated/schemas/consumption';
import { AiFeature } from '@service-cognition/generated/schemas/aiFeature';
import { describe, expect, it } from 'vitest';
import {
  byKind,
  byModel,
  fillSteps,
  kindOfFeature,
  NOTHING_USED,
  niceCeiling,
  tokensOf,
} from './token-usage';

const used = (
  inputTokens: number,
  more: Partial<Consumption> = {}
): Consumption => ({ ...NOTHING_USED, calls: 1, inputTokens, ...more });

const RESOURCES = [
  { resource: { feature: 'chat', model: 'model-a' }, used: used(5) },
  { resource: { feature: 'agent_session', model: 'model-a' }, used: used(10) },
  { resource: { feature: 'memory', model: 'model-b' }, used: used(7) },
  { resource: { feature: 'from_the_future', model: 'model-b' }, used: used(1) },
];

describe('kinds of work', () => {
  it('puts chats, agents and automations apart and the rest together', () => {
    expect(kindOfFeature(AiFeature.chat)).toBe('chat');
    expect(kindOfFeature(AiFeature.agent_session)).toBe('agents');
    expect(kindOfFeature(AiFeature.automation)).toBe('automations');
    expect(kindOfFeature('from_the_future')).toBe('other');
  });

  it('adds up to the same whole by kind and by model, the most first', () => {
    const kinds = byKind(RESOURCES);
    const models = byModel(RESOURCES);
    expect(kinds.map(({ key, used }) => [key, tokensOf(used)])).toEqual([
      ['chat', 12],
      ['agents', 10],
      ['other', 1],
    ]);
    expect(models.map(({ key, used }) => [key, tokensOf(used)])).toEqual([
      ['model-a', 15],
      ['model-b', 8],
    ]);
  });
});

describe('steps of a window', () => {
  it('has every UTC day, also those nothing was used in', () => {
    const steps = fillSteps({
      step: 'day',
      since: '2026-12-25T09:30:00Z',
      readAt: '2026-12-28T09:30:00Z',
      used: { steps: [{ start: '2026-12-26T00:00:00Z', used: used(3) }] },
    });
    expect(
      steps.map(({ start, used }) => [start.slice(0, 10), tokensOf(used)])
    ).toEqual([
      ['2026-12-25', 0],
      ['2026-12-26', 3],
      ['2026-12-27', 0],
      ['2026-12-28', 0],
    ]);
  });

  it('starts no step at the moment the window ends', () => {
    const steps = fillSteps({
      step: 'hour',
      since: '2026-12-27T09:00:00Z',
      readAt: '2026-12-28T09:00:00Z',
      used: { steps: [] },
    });
    expect(steps).toHaveLength(24);
    expect(steps.at(-1)?.start).toBe('2026-12-28T08:00:00.000Z');
  });
});

it('rounds the top of a chart up', () => {
  expect([0, 7, 10, 12, 230, 260_000].map(niceCeiling)).toEqual([
    1, 10, 10, 20, 250, 500_000,
  ]);
});
