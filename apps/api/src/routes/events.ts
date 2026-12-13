import type { FastifyInstance, FastifyReply } from 'fastify';
import type { AppDeps } from '../app.ts';
import { AppError } from '../errors.ts';
import { eventParams, parse } from '../lib/http.ts';
import { microCache } from '../lib/microCache.ts';
import { findEvents, findTickets } from '../repositories/eventRepository.ts';

/**
 * Public and identical for every buyer, so a CDN can answer almost all of these requests.
 * During an outage it may keep serving the last good copy for a minute.
 */
const publicCache = (reply: FastifyReply) =>
  reply.header('cache-control', 'public, max-age=1, stale-while-revalidate=2, stale-if-error=60');

export function eventRoutes(app: FastifyInstance, { pool, waitingRoom }: AppDeps): void {
  const loadEvents = microCache(1000, () => findEvents(pool));
  const loadTickets = microCache(1000, (eventId) => findTickets(pool, eventId));
  const loadQueue = microCache(500, (eventId) => waitingRoom.status(eventId));

  app.get('/api/events', async (_request, reply) => {
    const events = await loadEvents('all');
    publicCache(reply);
    return { events };
  });

  app.get('/api/events/:eventId', async (request, reply) => {
    const { eventId } = parse(eventParams, request.params);
    const event = (await loadEvents('all')).find((e) => e.id === eventId);
    if (!event) throw new AppError('NOT_FOUND', 'Event not found');
    publicCache(reply);
    return event;
  });

  app.get('/api/events/:eventId/tickets', async (request, reply) => {
    const { eventId } = parse(eventParams, request.params);
    const tickets = await loadTickets(eventId);
    if (tickets.length === 0) throw new AppError('NOT_FOUND', 'Event not found');
    publicCache(reply);
    return { tickets };
  });

  app.get('/api/events/:eventId/queue', async (request, reply) => {
    const { eventId } = parse(eventParams, request.params);
    const status = await loadQueue(eventId);
    reply.header('cache-control', 'public, max-age=1');
    return status;
  });
}
