import { realpathSync } from 'node:fs';
import { chromium, expect } from '@playwright/test';
import {
  MAIL_GZIP_BUDGET,
  measureColdMail,
  newMailPage,
  serveMarketingBuild,
} from './verifyHomepage';

const [baseline, count = '24'] = process.argv.slice(2);
const rounds = Number(count);
if (!baseline || !Number.isSafeInteger(rounds) || rounds < 2 || rounds % 2)
  throw new Error(
    'Usage: bun scripts/compareMail.ts BASELINE_DIST [even number of pairs]'
  );

function build(version: 'baseline' | 'current', directory: string) {
  return {
    version,
    directory,
    times: [] as number[],
    maxBytes: 0,
    requests: 0,
  };
}

const before = build('baseline', realpathSync(baseline));
const after = build('current', realpathSync('dist'));
if (before.directory === after.directory)
  throw new Error('Supply two different builds');
const browser = await chromium.launch();
try {
  // Reverse the order each round. Every visit gets a fresh context and cache.
  for (let i = 0; i < rounds; i++) {
    for (const site of i % 2 ? [after, before] : [before, after]) {
      const page = await newMailPage(browser);
      try {
        const server = serveMarketingBuild(site.directory);
        try {
          const { ms, bytes, chunks } = await measureColdMail(
            page,
            `http://127.0.0.1:${server.port}`,
            site.directory,
            site.version
          );
          site.times.push(ms);
          site.requests = Math.max(site.requests, chunks.length);
          site.maxBytes = Math.max(site.maxBytes, bytes);
        } finally {
          server.stop(true);
        }
      } finally {
        await page.close();
      }
    }
  }
} finally {
  await browser.close();
}

function summarize(site: typeof before) {
  const sorted = site.times.toSorted((a, b) => a - b);
  return {
    build: site.version,
    samples: sorted.length,
    medianMs: (sorted[rounds / 2 - 1] + sorted[rounds / 2]) / 2,
    p90Ms: sorted[Math.ceil(rounds * 0.9) - 1],
    maxGzipBytes: site.maxBytes,
    maxRequests: site.requests,
  };
}
const original = summarize(before);
const candidate = summarize(after);
console.table([original, candidate]);
expect(candidate.maxGzipBytes).toBeLessThan(MAIL_GZIP_BUDGET);
expect(candidate.medianMs, 'Cold Mail median regressed').toBeLessThanOrEqual(
  original.medianMs
);
