// The graph report may contain source identifiers, paths, evidence and commands.
// Keep it in memory: only fixed labels and aggregate counts appear in PR CI.
import { spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';

const SHA = /^[a-f0-9]{40}$/;
const MAX_OUTPUT = 64 * 1024 * 1024;
const TIMEOUT_MS = 7 * 60 * 1000;
const NOTE = [
  'Advisory only: the static graph misses some dynamic behavior and tests.',
  'Normal required checks are unchanged. An empty result is not proof of no impact.',
  'Run the affected tests locally and use broad checks for unknown areas.',
].join(' ');

export function graphArguments(base: string, head: string): string[] | null {
  if (!SHA.test(base) || !SHA.test(head)) return null;
  return [
    'run',
    '--manifest-path',
    'tooling/xtask/Cargo.toml',
    '--',
    'code-graph',
    'impact',
    '--base',
    base,
    '--head',
    head,
    '--json',
  ];
}

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('unexpected graph object');
  }
  return value as Record<string, unknown>;
}

function array(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new Error('unexpected graph list');
  return value;
}

function count(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new Error('unexpected graph count');
  }
  return value;
}

function sumGroupCounts(groups: unknown[]): number {
  return count(groups.reduce<number>((sum, group) => sum + count(record(group).tests), 0));
}

function sumGroupLists(groups: unknown[]): number {
  return count(groups.reduce<number>((sum, group) => sum + array(record(group).tests).length, 0));
}

function sumMapLists(value: unknown): number {
  return count(
    Object.values(record(value)).reduce<number>((sum, list) => sum + array(list).length, 0),
  );
}

// Validate the shape before counting, to avoid displaying zero for an unknown
// or malformed report. Never render an identifier, test command, log, or path.
export function summarizeImpact(value: unknown): string | null {
  try {
    const impact = record(value);
    const tests = record(impact.tests);
    const unknown = record(impact.unknown);
    const run = array(tests.run);
    const maybe = array(tests.maybe);
    const remote = array(tests.remote);
    const whole = array(tests.whole);
    return [
      '## Code graph advisory',
      '',
      '| Graph evidence | Count |',
      '| --- | ---: |',
      '| Changed code items | ' + array(impact.changed).length + ' |',
      '| New effects | ' + array(impact.new_effects).length + ' |',
      '| Removed effects | ' + array(impact.removed_effects).length + ' |',
      '| Reachable effects | ' + sumMapLists(impact.reachable_effects) + ' |',
      '| Dependent routes, tools, commands and extensions | ' + sumMapLists(impact.surfaces) + ' |',
      '| Named test recommendations | ' + sumGroupLists(run) + ' |',
      '| Groups with named tests | ' + run.length + ' |',
      '| Possible tests (ambiguous) | ' + sumGroupCounts(maybe) + ' |',
      '| Remote tests (cross-request) | ' + sumGroupCounts(remote) + ' |',
      '| Whole-package recommendations | ' + whole.length + ' |',
      '| Uncovered files | ' + array(tests.uncovered).length + ' |',
      '| Unmodelled changed files | ' + array(unknown.unmodelled_files).length + ' |',
      '| Loose changed files | ' + array(unknown.loose_files).length + ' |',
      '| Unresolved graph gaps | ' + array(unknown.gaps).length + ' |',
      '| Changed items with common names | ' + array(unknown.common_names).length + ' |',
      '| Unreferenced changed items | ' + array(unknown.unreferenced).length + ' |',
      '',
      NOTE,
      '',
      'Inspect detailed evidence locally with `just x code-graph impact --base <base-commit> --head <head-commit>`',
      'or `just x code-graph tests --base <base-commit> --head <head-commit>`.',
      '',
    ].join('\n');
  } catch {
    return null;
  }
}

export function unavailableSummary(): string {
  return [
    '## Code graph advisory',
    '',
    'Graph report unavailable (build, analysis, timeout, output limit or unsupported report shape).',
    NOTE,
    '',
  ].join('\n');
}

export function main(): void {
  let summary = unavailableSummary();
  const args = graphArguments(process.env.GRAPH_BASE_SHA || '', process.env.GRAPH_HEAD_SHA || '');
  if (args !== null) {
    try {
      // No shell interpolation or execution of suggested commands. Both output
      // streams stay out of public logs, including on build/analysis failure.
      const result = spawnSync('cargo', args, {
        encoding: 'utf8',
        timeout: TIMEOUT_MS,
        maxBuffer: MAX_OUTPUT,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      if (result.status === 0 && !result.error) {
        summary = summarizeImpact(JSON.parse(result.stdout)) ?? summary;
      }
    } catch {
      // Missing inputs/tooling, or unexpected output, cannot influence the gate.
    }
  }
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
  } else {
    // Some local CI runners have no summary destination. The same aggregate
    // summary is safe to show; raw graph output is never written to logs.
    console.log(summary);
  }
}
