import { defineConfig } from '@playwright/test';

/** Runs against the full Docker Compose stack: start it first with `pnpm start`. */
export default defineConfig({
  testDir: 'e2e',
  workers: 1, // All tests share the one demo event.
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: process.env.BASE_URL ?? 'http://localhost:8080',
    trace: 'retain-on-failure',
    locale: 'en-US',
    timezoneId: 'Asia/Tokyo',
  },
});
