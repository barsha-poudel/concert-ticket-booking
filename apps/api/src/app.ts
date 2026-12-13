import { randomUUID } from 'node:crypto';
import helmet from '@fastify/helmet';
import type { ApiErrorBody } from '@tickets/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Pool } from './db/pool.ts';
import { AppError, isDatabaseUnavailable } from './errors.ts';
import { metrics } from './lib/metrics.ts';
import { bookingRoutes } from './routes/bookings.ts';
import { countryRoutes } from './routes/countries.ts';
import { eventRoutes } from './routes/events.ts';
import { operationsRoutes } from './routes/operations.ts';
import { queueRoutes } from './routes/queue.ts';
import type { BookingService } from './services/bookingService.ts';
import type { CountryDirectory } from './services/countryDirectory.ts';
import type { PaymentService } from './services/paymentService.ts';
import type { WaitingRoom } from './services/waitingRoom.ts';

export interface AppDeps {
  pool: Pool;
  bookings: BookingService;
  payments: PaymentService;
  waitingRoom: WaitingRoom;
  countries: CountryDirectory;
  rateLimit: (action: string, userId: string) => Promise<void>;
  isShuttingDown: () => boolean;
}

/**
 * Requests that may wait for each database connection before new work is refused. A booking keeps a
 * connection for roughly 10 ms, so 25 in line means about 250 ms: half of the 500 ms target.
 */
const MAX_WAITING_PER_CONNECTION = 25;

export function createFastify(logLevel: string): FastifyInstance {
  return Fastify({
    logger: { level: logLevel },
    bodyLimit: 16 * 1024,
    requestTimeout: 15_000,
    // While shutting down, answer requests that still arrive normally instead of with a 503.
    return503OnClosing: false,
    // Reuse the load balancer's id, so one request can be followed across services.
    requestIdHeader: 'x-request-id',
    genReqId: () => randomUUID(),
  });
}

export async function registerApp(app: FastifyInstance, deps: AppDeps): Promise<void> {
  await app.register(helmet);

  // Load shedding: a quick "try again" is better than a queue that times out for everyone.
  const maxWaiting = (deps.pool.options.max ?? 10) * MAX_WAITING_PER_CONNECTION;
  app.addHook('onRequest', async (request, reply) => {
    reply.header('x-request-id', request.id);
    // Nothing may be cached unless a route says so: most answers belong to one buyer.
    reply.header('cache-control', 'no-store');
    metrics.poolWaiting.set(deps.pool.waitingCount);
    if (request.url.startsWith('/api/') && deps.pool.waitingCount >= maxWaiting) {
      metrics.shed.inc();
      throw new AppError('OVERLOADED', 'Very busy right now. Please try again shortly.');
    }
  });

  app.addHook('onResponse', async (request, reply) => {
    metrics.http.observe(
      {
        method: request.method,
        route: request.routeOptions.url ?? 'unknown', // The pattern, never the raw URL.
        status: reply.statusCode,
      },
      reply.elapsedTime / 1000,
    );
  });

  app.setErrorHandler((error, request, reply) => {
    const known = toAppError(error);
    if (known.status >= 500) request.log.error({ err: error }, 'request failed');
    if (known.code === 'OVERLOADED') reply.header('retry-after', '2');

    const body: ApiErrorBody = {
      error: {
        code: known.code,
        message: known.message,
        requestId: request.id,
        ...(known.details !== undefined && { details: known.details }),
      },
    };
    return reply.code(known.status).header('cache-control', 'no-store').send(body);
  });
  app.setNotFoundHandler(() => {
    throw new AppError('NOT_FOUND', 'No such endpoint');
  });

  countryRoutes(app, deps);
  eventRoutes(app, deps);
  queueRoutes(app, deps);
  bookingRoutes(app, deps);
  operationsRoutes(app, deps);
}

function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  if (isDatabaseUnavailable(error)) {
    return new AppError('OVERLOADED', 'Booking is temporarily unavailable. Please try again.');
  }
  // Errors raised by Fastify itself, such as malformed JSON.
  const status = (error as { statusCode?: number }).statusCode;
  if (status && status >= 400 && status < 500) {
    return new AppError('VALIDATION_FAILED', (error as Error).message);
  }
  return new AppError('INTERNAL', 'Something went wrong'); // Details go to the log only.
}
