import type { Redis } from 'ioredis';
import { AppError } from '../errors.ts';

const WINDOW_SECONDS = 10;

const COUNT_REQUEST = `
  local count = redis.call('INCR', KEYS[1])
  if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
  return count
`;

/**
 * Limits how often one user can call an action, across all API instances. Without Redis it lets
 * requests through: turning away every buyer would be worse than a missing limit.
 */
export function createRateLimiter(redis: Redis, limit: number) {
  return async (action: string, userId: string): Promise<void> => {
    const key = `rate:${action}:${userId}`;
    const count = await redis.eval(COUNT_REQUEST, 1, key, WINDOW_SECONDS).catch(() => 0);
    if (Number(count) > limit) {
      throw new AppError('RATE_LIMITED', 'Too many requests. Please wait a few seconds.');
    }
  };
}
