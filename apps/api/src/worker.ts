/**
 * Finishes what a crash or timeout left undone, and closes expired bookings.
 *
 * Any number of workers can run side by side: each takes different rows. If none is running,
 * sales continue and stay correct, only unfinished payments wait.
 */
import { setTimeout as sleep } from 'node:timers/promises';
import Fastify from 'fastify';
import { loadConfig } from './config.ts';
import { createContainer } from './container.ts';
import { registry } from './lib/metrics.ts';

const INTERVAL_MS = 1000;

const config = loadConfig();
const app = Fastify({ logger: { level: config.LOG_LEVEL } });
const { payments, bookings, close } = await createContainer(config, app.log);

let lastRun = Date.now();
app.get('/healthz', async (_request, reply) => {
  const ok = Date.now() - lastRun < 60_000;
  reply.code(ok ? 200 : 503);
  return { ok };
});
app.get('/metrics', async (_request, reply) => {
  reply.type(registry.contentType);
  return registry.metrics();
});
await app.listen({ host: config.HOST, port: config.WORKER_PORT });

const stop = new AbortController();
process.on('SIGTERM', () => stop.abort());
process.on('SIGINT', () => stop.abort());

while (!stop.signal.aborted) {
  for (const job of [() => payments.recoverUnfinished(), () => bookings.closeExpired()]) {
    await job().catch((error) => app.log.error({ err: error }, 'worker job failed'));
  }
  lastRun = Date.now();
  await sleep(INTERVAL_MS, undefined, { signal: stop.signal }).catch(() => {});
}
await app.close();
await close();
