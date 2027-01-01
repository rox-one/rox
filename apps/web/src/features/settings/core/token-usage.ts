import type { Consumption } from '@service-auth/generated/schemas/consumption';
import type { RecentStep } from '@service-auth/generated/schemas/recentStep';
import type { ResourceConsumption } from '@service-auth/generated/schemas/resourceConsumption';
import type { StepConsumption } from '@service-auth/generated/schemas/stepConsumption';
import { AiFeature } from '@service-cognition/generated/schemas/aiFeature';

/** The kinds of work the page tells apart. */
export type WorkKind = 'chat' | 'agents' | 'automations' | 'other';

const KIND_OF_FEATURE: Record<AiFeature, WorkKind> = {
  chat: 'chat',
  chat_rename: 'chat',
  memory: 'chat',
  agent_session: 'agents',
  agent_repository_choice: 'agents',
  agent_mode_choice: 'agents',
  agent_activity_summary: 'agents',
  non_billable_agent_session: 'agents',
  channel_bot: 'agents',
  bot_background: 'agents',
  automation: 'automations',
  routine_condition: 'automations',
  routine_code_upgrade: 'automations',
  dynamic_completions_api: 'other',
  call_summary: 'other',
  ai_projection: 'other',
  ai_editing: 'other',
  import: 'other',
  dictation: 'other',
  image_generation: 'other',
  email_focus: 'other',
  web_search: 'other',
  message_translation: 'other',
  email_draft_reply: 'other',
  email_draft_reply_free: 'other',
};

export const isKnownFeature = (feature: string): feature is AiFeature =>
  Object.hasOwn(AiFeature, feature);

/** A feature added on the server later counts as other work. */
export const kindOfFeature = (feature: string): WorkKind =>
  isKnownFeature(feature) ? KIND_OF_FEATURE[feature] : 'other';

/** What the running time of a bot's browser is recorded as, not a model. */
export const BROWSER_TIME = 'cloudflare-browser-run';
/** The same for a bot's computer. */
export const COMPUTER_TIME = 'e2b-sandbox';

export const NOTHING_USED: Consumption = {
  calls: 0,
  inputTokens: 0,
  outputTokens: 0,
  cachedTokens: 0,
  audioMs: 0,
  costNanoUsd: 0,
  browserCostNanoUsd: 0,
  unpricedCalls: 0,
  ownKeyCalls: 0,
};

/** Input and output, as stats.rox.one adds them up; cache is told apart. */
export const tokensOf = (used: Consumption) =>
  used.inputTokens + used.outputTokens;

const add = (a: Consumption, b: Consumption): Consumption => ({
  calls: a.calls + b.calls,
  inputTokens: a.inputTokens + b.inputTokens,
  outputTokens: a.outputTokens + b.outputTokens,
  cachedTokens: a.cachedTokens + b.cachedTokens,
  audioMs: a.audioMs + b.audioMs,
  costNanoUsd: a.costNanoUsd + b.costNanoUsd,
  browserCostNanoUsd: a.browserCostNanoUsd + b.browserCostNanoUsd,
  unpricedCalls: a.unpricedCalls + b.unpricedCalls,
  ownKeyCalls: a.ownKeyCalls + b.ownKeyCalls,
});

export type UsageGroup<K extends string> = { key: K; used: Consumption };

function groupBy<K extends string>(
  resources: readonly ResourceConsumption[],
  keyOf: (resource: ResourceConsumption['resource']) => K
): UsageGroup<K>[] {
  const groups = new Map<K, Consumption>();
  for (const { resource, used } of resources) {
    const key = keyOf(resource);
    groups.set(key, add(groups.get(key) ?? NOTHING_USED, used));
  }
  return [...groups]
    .map(([key, used]) => ({ key, used }))
    .sort(
      (a, b) =>
        tokensOf(b.used) - tokensOf(a.used) ||
        b.used.costNanoUsd - a.used.costNanoUsd ||
        a.key.localeCompare(b.key)
    );
}

/** By kind of work, the most tokens first. Adds up to the whole. */
export const byKind = (resources: readonly ResourceConsumption[]) =>
  groupBy(resources, ({ feature }) => kindOfFeature(feature));

/** By model, the most tokens first. Adds up to the whole. */
export const byModel = (resources: readonly ResourceConsumption[]) =>
  groupBy(resources, ({ model }) => model);

const HOUR_MS = 60 * 60 * 1000;
const STEP_MS: Record<RecentStep, number> = {
  hour: HOUR_MS,
  day: 24 * HOUR_MS,
};

/** Every hour or day of the window in order, with those nothing was used in. */
export function fillSteps(report: {
  step: RecentStep;
  since: string;
  readAt: string;
  used: { steps: readonly StepConsumption[] };
}): StepConsumption[] {
  const length = STEP_MS[report.step];
  const used = new Map(
    report.used.steps.map((it) => [Date.parse(it.start), it.used])
  );
  const until = Date.parse(report.readAt);
  const filled: StepConsumption[] = [];
  // UTC hours and days are whole multiples of their length since the epoch.
  let at = Math.floor(Date.parse(report.since) / length) * length;
  for (; at < until; at += length) {
    filled.push({
      start: new Date(at).toISOString(),
      used: used.get(at) ?? NOTHING_USED,
    });
  }
  return filled;
}

/** A round number at or above `value`, for the top of a chart. */
export function niceCeiling(value: number): number {
  if (value <= 0) return 1;
  const unit = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 2.5, 5, 10].find((it) => it * unit >= value) ?? 10;
  return step * unit;
}
