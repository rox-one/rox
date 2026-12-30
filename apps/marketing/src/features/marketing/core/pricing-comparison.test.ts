import { describe, expect, it } from 'vitest';
import {
  DEFAULT_COMPARISON_TOOLS,
  summarizeComparison,
} from './pricing-comparison';

describe('pricing comparison', () => {
  it('compares the default business stack with Rox Pro', () => {
    // Superhuman $33 + Notion $20 + Jira $15.56 + Slack $15 + Granola $14 + HubSpot $90.
    expect(summarizeComparison(DEFAULT_COMPARISON_TOOLS, 5)).toEqual({
      retainedCents: 0,
      toolsCents: 1125360,
      macroCents: 240000,
      differenceCents: 885360,
    });
  });

  it('counts only selected subscriptions and scales the difference by people', () => {
    expect(summarizeComparison(['notion', 'calendly', 'otter'], 3)).toEqual({
      retainedCents: 0,
      toolsCents: 179964,
      macroCents: 144000,
      differenceCents: 35964,
    });
  });

  it('reports additional cost when Rox costs more instead of claiming savings', () => {
    expect(summarizeComparison(['notion'], 1).differenceCents).toBe(-24000);
    expect(summarizeComparison([], 5).differenceCents).toBe(-240000);
    expect(summarizeComparison(['notion', 'airtable'], 1).differenceCents).toBe(
      0
    );
  });

  it('counts one CRM licence in a five-person team and keeps it out of savings', () => {
    const crm = { seats: 1, monthlyCents: 1299, keep: true };
    expect(summarizeComparison(['hubspot'], 5, { hubspot: crm })).toEqual({
      toolsCents: 12 * 1299,
      retainedCents: 12 * 1299,
      macroCents: 240000,
      differenceCents: -240000,
    });
    const mixed = summarizeComparison(['hubspot', 'notion'], 5, {
      hubspot: crm,
    });
    expect(mixed.differenceCents).toBe(5 * 12 * 2000 - 240000);
  });

  it('respects zero prices, team size and deselection', () => {
    const subscriptions = {
      notion: { monthlyCents: 0 },
      hubspot: { seats: 4, keep: true },
    };
    expect(summarizeComparison(['notion'], 3, subscriptions).toolsCents).toBe(
      0
    );
    expect(
      summarizeComparison(['hubspot'], 2, subscriptions).retainedCents
    ).toBe(2 * 9000 * 12);
  });
});
