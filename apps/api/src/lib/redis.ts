import { Redis } from 'ioredis';

/**
 * Redis is optional at runtime, so commands fail fast instead of queueing while it is down.
 * Callers decide what to do without it.
 */
export function createRedis(url: string): Redis {
  const redis = new Redis(url, {
    lazyConnect: true,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 0,
    connectTimeout: 1000,
    commandTimeout: 300,
    retryStrategy: (attempt) => Math.min(attempt * 200, 2000),
  });
  redis.on('error', () => {}); // Reported by the callers, which know what they were doing.
  return redis;
}
