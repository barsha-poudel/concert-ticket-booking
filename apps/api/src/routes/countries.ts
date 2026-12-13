import type { FastifyInstance } from 'fastify';
import type { AppDeps } from '../app.ts';

export function countryRoutes(app: FastifyInstance, { countries }: AppDeps): void {
  app.get('/api/countries', async (_request, reply) => {
    const list = await countries.list();
    // Hardly ever changes. Without the capitals, a better answer is probably coming soon.
    const maxAge = list.complete ? 3600 : 10;
    reply.header('cache-control', `public, max-age=${maxAge}, stale-if-error=86400`);
    return { countries: list.countries };
  });
}
