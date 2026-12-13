/**
 * Stands in for a payment company. It runs as its own service so that the API has to deal with
 * real network calls, real timeouts and a provider that remembers payments when we crash.
 *
 * Payments are kept in memory: fine for a simulator, never for the real thing.
 */
import { setTimeout as sleep } from 'node:timers/promises';
import Fastify from 'fastify';

type Status = 'authorized' | 'declined' | 'captured' | 'voided';
const payments = new Map<string, Status>();

/** Average time to authorize a card. Real ones take a second or more, because the bank is asked. */
const LATENCY_MS = Number(process.env.LATENCY_MS ?? 2000);
const SLOW_MS = 10_000; // Longer than the API is willing to wait.
const bankDelay = () => LATENCY_MS * (0.7 + Math.random() * 0.6);

const app = Fastify({ logger: { level: process.env.LOG_LEVEL ?? 'info' } });

interface ById {
  Params: { id: string };
}

app.put<ById & { Body: { simulate: 'success' | 'decline' | 'timeout' } }>(
  '/payments/:id',
  async ({ params: { id }, body }) => {
    // Repeating a request returns the first answer. A voided id can never be authorized.
    if (!payments.has(id))
      payments.set(id, body.simulate === 'decline' ? 'declined' : 'authorized');
    await sleep(body.simulate === 'timeout' ? SLOW_MS : bankDelay());
    return { status: payments.get(id) };
  },
);

app.get<ById>('/payments/:id', async ({ params: { id } }) => ({
  status: payments.get(id) ?? 'not_found',
}));

app.post<ById>('/payments/:id/capture', async ({ params: { id } }, reply) => {
  const status = payments.get(id);
  if (status !== 'authorized' && status !== 'captured') return reply.code(409).send({ status });
  payments.set(id, 'captured');
  return { status: 'captured' };
});

app.post<ById>('/payments/:id/void', async ({ params: { id } }, reply) => {
  if (payments.get(id) === 'captured') return reply.code(409).send({ status: 'captured' });
  payments.set(id, 'voided');
  return { status: 'voided' };
});

app.get('/healthz', async () => ({ ok: true }));

process.on('SIGTERM', () => app.close());
await app.listen({ host: '0.0.0.0', port: Number(process.env.PORT ?? 4000) });
