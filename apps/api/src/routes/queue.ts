import { redeemQueueSchema } from '@tickets/shared/schemas';
import type { FastifyInstance } from 'fastify';
import type { AppDeps } from '../app.ts';
import { eventParams, parse, requireUser } from '../lib/http.ts';

export function queueRoutes(app: FastifyInstance, { waitingRoom, rateLimit }: AppDeps): void {
  app.post('/api/events/:eventId/queue', async (request) => {
    const { eventId } = parse(eventParams, request.params);
    const userId = requireUser(request);
    await rateLimit('queue', userId);
    return waitingRoom.join(eventId, userId);
  });

  app.post('/api/events/:eventId/queue/pass', async (request) => {
    const { eventId } = parse(eventParams, request.params);
    const { queueToken } = parse(redeemQueueSchema, request.body);
    const userId = requireUser(request);
    await rateLimit('queue', userId);
    return waitingRoom.redeem(eventId, userId, queueToken);
  });
}
