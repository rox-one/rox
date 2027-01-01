import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';
import { englishInterface } from '../english';

const port = Number(process.env.FUNCTIONAL_TEST_PORT ?? 4191);

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  // Under CPU pressure about 0.3% of these tests miss a deadline (seen at both 4
  // and 8 workers on 8 CPUs), which fails about one full run in five. A retried
  // test still shows as flaky in the output.
  retries: process.env.CI ? 1 : 0,
  workers: Number(process.env.FUNCTIONAL_TEST_WORKERS ?? 1),
  forbidOnly: !!process.env.CI,
  reporter: process.env.PLAYWRIGHT_JUNIT_DIR
    ? [
        ['list'],
        [
          'junit',
          { outputFile: `${process.env.PLAYWRIGHT_JUNIT_DIR}/functional.xml` },
        ],
      ]
    : 'list',
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    // Lists draw at 90 % unless a person picks a size. Tests that measure rows
    // and columns are written for the standard size.
    storageState: englishInterface(`http://127.0.0.1:${port}`, {
      'rox:view:content-scale': '100',
    }),
    headless: true,
    // Recording every test took 28 to 47 % of the measured run time, and CI
    // does not upload these traces.
    trace: process.env.CI ? 'off' : 'retain-on-failure',
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    },
  },
  webServer: {
    cwd: fileURLToPath(new URL('../../', import.meta.url)),
    command:
      'just ensure-cache-wasm && just ensure-database-sql-wasm && bunx --bun vite build --config tests/functional/vite.config.ts && bunx --bun vite preview --config tests/functional/vite.config.ts',
    url: `http://127.0.0.1:${port}/tests/functional/optimistic-mutations/index.html`,
    reuseExistingServer: false,
    timeout: 480_000,
    env: {
      MODE: 'development',
      NODE_ENV: 'production',
      FUNCTIONAL_TEST_PORT: String(port),
      ROX_DEV_HTTPS: 'false',
      VITE_LOCAL_SERVERS: 'ALL',
      VITE_LOCAL_BACKEND_ORIGIN: 'same-origin',
      VITE_ENABLE_BROWSER_OTEL: 'false',
    },
  },
});
