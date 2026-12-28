import assert from 'node:assert/strict';
import { test } from 'node:test';
import { graphArguments, summarizeImpact, unavailableSummary } from './code_graph_advisory.ts';

const BASE = '0123456789abcdef0123456789abcdef01234567';
const HEAD = 'abcdef0123456789abcdef0123456789abcdef01';
const PRIVATE = 'DO_NOT_PUBLISH_THIS_PATH_OR_CODE';

function report() {
  const evidence = { id: PRIVATE, why: [PRIVATE], place: PRIVATE };
  return {
    changed: [evidence, evidence],
    new_effects: [evidence],
    removed_effects: [],
    reachable_effects: { [PRIVATE]: [evidence, evidence, evidence] },
    surfaces: { [PRIVATE]: [evidence] },
    new_logs: [PRIVATE],
    tests: {
      run: [{ package: PRIVATE, command: PRIVATE, tests: [evidence, evidence] }],
      maybe: [{ package: PRIVATE, tests: 4 }],
      remote: [{ package: PRIVATE, tests: 6 }],
      whole: [{ package: PRIVATE, command: PRIVATE, reasons: [PRIVATE] }],
      uncovered: [PRIVATE],
    },
    unknown: {
      unmodelled_files: [PRIVATE],
      loose_files: [],
      gaps: [PRIVATE, PRIVATE],
      common_names: [],
      unreferenced: [PRIVATE],
    },
  };
}

test('the graph reads the exact requested revisions without shell input', () => {
  assert.deepEqual(graphArguments(BASE, HEAD), [
    'run',
    '--manifest-path',
    'tooling/xtask/Cargo.toml',
    '--',
    'code-graph',
    'impact',
    '--base',
    BASE,
    '--head',
    HEAD,
    '--json',
  ]);
  assert.equal(graphArguments('--help', HEAD), null);
  assert.equal(graphArguments(BASE, 'main'), null);
});

test('only aggregate graph and test counts are published', () => {
  const summary = summarizeImpact(report());
  assert.ok(summary);
  assert.ok(summary.includes('| Changed code items | 2 |'));
  assert.ok(summary.includes('| Named test recommendations | 2 |'));
  assert.ok(summary.includes('| Possible tests (ambiguous) | 4 |'));
  assert.ok(summary.includes('| Remote tests (cross-request) | 6 |'));
  assert.ok(summary.includes('| Whole-package recommendations | 1 |'));
  assert.ok(summary.includes('| Unresolved graph gaps | 2 |'));
  assert.ok(summary.includes('Normal required checks are unchanged'));
  assert.ok(!summary.includes(PRIVATE));
});

test('invalid or unknown reports never look like zero impact', () => {
  assert.equal(summarizeImpact(null), null);
  assert.equal(summarizeImpact({ tests: { run: [] } }), null);
  const malformed = report();
  malformed.tests.maybe[0].tests = -1;
  assert.equal(summarizeImpact(malformed), null);
  assert.ok(unavailableSummary().includes('Graph report unavailable'));
  assert.ok(unavailableSummary().includes('Normal required checks are unchanged'));
});

test('a valid empty test recommendation is still explicitly advisory', () => {
  const empty = report();
  empty.tests.run = [];
  empty.tests.maybe = [];
  empty.tests.remote = [];
  empty.tests.whole = [];
  const summary = summarizeImpact(empty);
  assert.ok(summary);
  assert.ok(summary.includes('| Named test recommendations | 0 |'));
  assert.ok(summary.includes('An empty result is not proof of no impact'));
});
