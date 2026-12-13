import { z } from 'zod';

const configSchema = z.object({
  NODE_ENV: z.string().default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().default(3000),
  WORKER_PORT: z.coerce.number().int().default(3001),
  LOG_LEVEL: z.string().default('info'),

  DATABASE_URL: z.url(),
  /** Per process. Instances x this number must stay below Postgres max_connections. */
  DB_POOL_MAX: z.coerce.number().int().positive().default(10),
  REDIS_URL: z.url(),
  PAYMENT_PROVIDER_URL: z.url(),
  /** Must stay below the payment lease (10 s), or the worker would step in too early. */
  PAYMENT_TIMEOUT_MS: z.coerce.number().int().positive().max(8000).default(6000),

  COUNTRY_API_URL: z.url().default('https://api.worldbank.org/v2/country?format=json&per_page=400'),

  TOKEN_SECRET: z.string().min(16),
  HOLD_SECONDS: z.coerce.number().int().positive().default(300),
  PASS_TTL_SECONDS: z.coerce.number().int().positive().default(600),
  ADMISSION_RATE_PER_SECOND: z.coerce.number().int().positive().default(50),
});

export type Config = z.infer<typeof configSchema>;

/** Fails at startup, not on the first request, when something is missing. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = configSchema.safeParse(env);
  if (!result.success) {
    throw new Error(`Invalid configuration:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
