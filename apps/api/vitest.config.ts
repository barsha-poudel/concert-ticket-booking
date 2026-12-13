import { defineConfig } from 'vitest/config';

const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://tickets:tickets@127.0.0.1:55432/tickets_test';

export default defineConfig({
  test: {
    env: {
      DATABASE_URL: TEST_DATABASE_URL,
      // Redis database 1, so tests never touch the queue of a running demo.
      REDIS_URL: process.env.TEST_REDIS_URL ?? 'redis://127.0.0.1:56379/1',
      PAYMENT_PROVIDER_URL: 'http://unused.invalid',
      TOKEN_SECRET: 'test-secret-test-secret',
      ADMISSION_RATE_PER_SECOND: '100000',
      LOG_LEVEL: 'silent',
    },
    globalSetup: './test/globalSetup.ts',
    // The recovery worker looks at every unfinished payment, so files must not overlap.
    fileParallelism: false,
    testTimeout: 20_000,
  },
});
