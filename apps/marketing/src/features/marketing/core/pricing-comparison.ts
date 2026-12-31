import {
  macroAnnualCost,
  SAVINGS_TOOLS,
  type SavingsPlan,
  type SavingsToolId,
} from './savings-calculator';

export type ComparisonTool = {
  id: string;
  name: string;
  plan: SavingsPlan;
  source: string;
};

// Reuse the tiered catalog used by /tour; /pricing shows just one relevant plan.
function comparisonTool(
  id: SavingsToolId,
  planId: string,
  source: string
): ComparisonTool {
  const tool = SAVINGS_TOOLS.find((item) => item.id === id);
  const plan = tool?.plans.find((item) => item.id === planId);
  if (!tool || !plan)
    throw new Error(`Unknown comparison plan: ${id}/${planId}`);
  return { id, name: tool.name, plan, source };
}

/** Published USD seat rates. Annual billing except where noted in the UI. */
export const COMPARISON_GROUPS: readonly {
  name: string;
  tools: readonly ComparisonTool[];
}[] = [
  {
    name: 'Почта и чат',
    tools: [
      comparisonTool(
        'superhuman',
        'business',
        'https://superhuman.com/plans/mail'
      ),
      comparisonTool('slack', 'business-plus', 'https://slack.com/pricing'),
    ],
  },
  {
    name: 'Документы, таблицы и проекты',
    tools: [
      comparisonTool('notion', 'business', 'https://www.notion.com/pricing'),
      {
        id: 'airtable',
        name: 'Airtable',
        plan: { id: 'team', name: 'Team', monthlyCents: 2000 },
        source: 'https://airtable.com/pricing',
      },
      comparisonTool('linear', 'business', 'https://linear.app/pricing'),
      comparisonTool(
        'jira',
        'premium',
        'https://www.atlassian.com/software/jira/pricing'
      ),
      comparisonTool('asana', 'advanced', 'https://asana.com/pricing'),
      comparisonTool('clickup', 'business', 'https://clickup.com/pricing'),
    ],
  },
  {
    name: 'CRM',
    tools: [
      {
        id: 'attio',
        name: 'Attio',
        plan: { id: 'pro', name: 'Pro', monthlyCents: 7900 },
        source: 'https://attio.com/pricing/usd',
      },
      comparisonTool(
        'hubspot',
        'professional',
        'https://www.hubspot.com/pricing/sales'
      ),
      comparisonTool(
        'salesforce',
        'pro',
        'https://www.salesforce.com/sales/pricing/'
      ),
    ],
  },
  {
    name: 'Звонки, записи и встречи',
    tools: [
      {
        id: 'granola',
        name: 'Granola',
        plan: { id: 'business', name: 'Business', monthlyCents: 1400 },
        source: 'https://www.granola.ai/pricing',
      },
      {
        id: 'fireflies',
        name: 'Fireflies',
        plan: { id: 'business', name: 'Business', monthlyCents: 1900 },
        source: 'https://fireflies.ai/pricing',
      },
      {
        id: 'zoom',
        name: 'Zoom',
        plan: { id: 'pro', name: 'Workplace Pro', monthlyCents: 1416 },
        source: 'https://zoom.us/pricing',
      },
      {
        id: 'otter',
        name: 'Otter',
        plan: { id: 'business', name: 'Business', monthlyCents: 1999 },
        source: 'https://otter.ai/pricing',
      },
      {
        id: 'calendly',
        name: 'Calendly',
        plan: { id: 'standard', name: 'Standard', monthlyCents: 1000 },
        source: 'https://calendly.com/pricing',
      },
    ],
  },
  {
    name: 'Файлы и PDF',
    tools: [
      {
        id: 'dropbox',
        name: 'Dropbox',
        plan: { id: 'standard', name: 'Standard', monthlyCents: 1500 },
        source: 'https://www.dropbox.com/plans',
      },
      {
        id: 'acrobat',
        name: 'Adobe Acrobat',
        plan: { id: 'pro-teams', name: 'Pro for teams', monthlyCents: 2399 },
        source: 'https://www.adobe.com/acrobat/business/pricing/plans.html',
      },
    ],
  },
];

export const COMPARISON_TOOLS = COMPARISON_GROUPS.flatMap(
  (group) => group.tools
);
export const ADDITIONAL_COMPARISON_TOOLS = [
  'attio',
  'linear',
  'salesforce',
  'airtable',
  'asana',
  'clickup',
  'zoom',
  'otter',
  'fireflies',
  'acrobat',
];
export const DEFAULT_COMPARISON_TOOLS = [
  'superhuman',
  'notion',
  'jira',
  'slack',
  'granola',
  'hubspot',
];

export type Subscription = {
  seats?: number;
  monthlyCents?: number;
  keep?: boolean;
};

export type Subscriptions = Partial<Record<string, Subscription>>;

export function seatCount(team: number, subscription?: Subscription) {
  return Math.min(team, Math.max(1, Math.trunc(subscription?.seats ?? team)));
}

export function annualSubscription(
  tool: ComparisonTool,
  team: number,
  subscription?: Subscription
) {
  return (
    (subscription?.monthlyCents ?? tool.plan.monthlyCents) *
    seatCount(team, subscription) *
    12
  );
}

export function summarizeComparison(
  selected: readonly string[],
  seats: number,
  subscriptions: Subscriptions = {}
) {
  let toolsCents = 0;
  let retainedCents = 0;
  for (const tool of COMPARISON_TOOLS) {
    if (!selected.includes(tool.id)) continue;
    const subscription = subscriptions[tool.id];
    const annual = annualSubscription(tool, seats, subscription);
    toolsCents += annual;
    if (subscription?.keep) retainedCents += annual;
  }
  const macroCents = macroAnnualCost(seats);
  return {
    toolsCents,
    retainedCents,
    macroCents,
    differenceCents: toolsCents - retainedCents - macroCents,
  };
}
