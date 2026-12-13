import type { FastifyInstance } from 'fastify';
import type { AppDeps } from '../app.ts';
import { registry } from '../lib/metrics.ts';

/** For the platform, not for buyers. The load balancer does not expose these paths. */
export function operationsRoutes(app: FastifyInstance, { pool, isShuttingDown }: AppDeps): void {
  /** Is the process alive? Failing this restarts it, so it must not depend on the database. */
  app.get('/healthz', async () => ({ ok: true }));

  /** Should it receive traffic? Redis is left out because bookings work without it. */
  app.get('/readyz', async (_request, reply) => {
    const ready =
      !isShuttingDown() &&
      (await pool.query('SELECT 1').then(
        () => true,
        () => false,
      ));
    reply.code(ready ? 200 : 503);
    return { ready };
  });

  app.get('/metrics', async (_request, reply) => {
    reply.type(registry.contentType);
    return registry.metrics();
  });
}
