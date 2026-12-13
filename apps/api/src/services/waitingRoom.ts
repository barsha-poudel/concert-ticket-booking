import type { AdmissionPass, QueueStatus, QueueTicket } from '@tickets/shared';
import type { Redis } from 'ioredis';
import type { Config } from '../config.ts';
import { AppError } from '../errors.ts';
import type { Logger } from '../lib/logger.ts';
import type { TokenSigner } from '../lib/tokens.ts';

const QUEUE_TTL_SECONDS = 3600;
/** Per API instance, while Redis is down. Low on purpose: the database has no other protection. */
const FALLBACK_PER_SECOND = 20;

/**
 * Optionally joins, then moves "now serving" forward at a fixed rate and returns both counters.
 * Redis runs a script without interruption, so all API instances share one queue and one pace.
 *
 * Admissions build up with time. While people are waiting they all count, even if nobody asked for
 * a while, so the pace does not depend on how often clients poll. The 30 second cap avoids a flood
 * after an outage. When the line is empty only one second is kept, enough that nobody waits on a
 * quiet day.
 *
 * A number is used up once it lets its owner in. Coming back later means a new number.
 */
const ADVANCE_QUEUE = `
  local state, userKey = KEYS[1], KEYS[2]
  local rate, joining, ttl = tonumber(ARGV[1]), ARGV[2] == '1', tonumber(ARGV[3])
  local time = redis.call('TIME')
  local now = time[1] * 1000 + math.floor(time[2] / 1000)

  local issued = tonumber(redis.call('HGET', state, 'issued') or 0)
  local serving = tonumber(redis.call('HGET', state, 'serving') or 0)
  local savedMs = issued > serving and 30000 or 1000

  local number = 0
  if joining then
    number = tonumber(redis.call('GET', userKey) or 0)
    if number == 0 then
      issued = redis.call('HINCRBY', state, 'issued', 1)
      number = issued
      redis.call('SET', userKey, number, 'EX', ttl)
    end
  end

  local paidUntil = math.max(tonumber(redis.call('HGET', state, 'paidUntil') or 0), now - savedMs)
  local admit = math.min(math.floor((now - paidUntil) * rate / 1000), issued - serving)
  if admit > 0 then
    serving = serving + admit
    redis.call('HSET', state, 'serving', serving, 'paidUntil', paidUntil + admit * 1000 / rate)
  end
  if joining and number <= serving then redis.call('DEL', userKey) end
  return { number, serving, issued }
`;

/**
 * Controls how many buyers may try to book at once. It protects the database from the crowd; it
 * plays no part in preventing double-booking, so losing it is inconvenient but never unsafe.
 */
export class WaitingRoom {
  readonly #redis: Redis;
  readonly #tokens: TokenSigner;
  readonly #config: Pick<Config, 'ADMISSION_RATE_PER_SECOND' | 'PASS_TTL_SECONDS'>;
  readonly #log: Logger;
  #fallback = { second: 0, admitted: 0 };

  constructor(redis: Redis, tokens: TokenSigner, config: Config, log: Logger) {
    this.#redis = redis;
    this.#tokens = tokens;
    this.#config = config;
    this.#log = log;
  }

  /** Joining twice returns the same number, so refreshing the page does not lose your place. */
  async join(eventId: string, userId: string): Promise<QueueTicket> {
    let queue: { number: number; serving: number };
    try {
      queue = await this.#advance(eventId, userId);
    } catch (error) {
      this.#log.warn({ err: error }, 'waiting room unavailable, admitting directly');
      this.#useFallback();
      queue = { number: 0, serving: 0 };
    }
    return {
      number: queue.number,
      nowServing: queue.serving,
      admittedPerSecond: this.#config.ADMISSION_RATE_PER_SECOND,
      queueToken: this.#tokens.sign({
        kind: 'queue',
        eventId,
        userId,
        number: queue.number,
        expiresAt: Date.now() + QUEUE_TTL_SECONDS * 1000,
      }),
      pass: queue.number <= queue.serving ? this.#issuePass(eventId, userId) : null,
    };
  }

  async status(eventId: string): Promise<QueueStatus> {
    const { serving } = await this.#advance(eventId).catch(() => {
      throw new AppError('OVERLOADED', 'The waiting room is temporarily unavailable');
    });
    return { nowServing: serving, admittedPerSecond: this.#config.ADMISSION_RATE_PER_SECOND };
  }

  async redeem(eventId: string, userId: string, queueToken: string): Promise<AdmissionPass> {
    const claims = this.#tokens.verify(queueToken, { kind: 'queue', eventId, userId });
    if (!claims) throw new AppError('QUEUE_RESET', 'Your place in line has expired. Join again.');

    let queue: { serving: number; issued: number };
    try {
      queue = await this.#advance(eventId);
    } catch {
      this.#useFallback();
      return this.#issuePass(eventId, userId);
    }
    // A number higher than any issued means Redis lost its data and the count started over.
    if (claims.number > queue.issued) {
      throw new AppError('QUEUE_RESET', 'The line was restarted. Join again.');
    }
    if (claims.number > queue.serving) {
      throw new AppError('NOT_YOUR_TURN', 'It is not your turn yet');
    }
    // Their turn is used. Booking again after this pass expires means lining up again.
    await this.#redis.del(userKey(eventId, userId)).catch(() => {});
    return this.#issuePass(eventId, userId);
  }

  assertPass(eventId: string, userId: string, token: string | undefined): void {
    if (!token || !this.#tokens.verify(token, { kind: 'pass', eventId, userId })) {
      throw new AppError('PASS_REQUIRED', 'Join the queue to get a valid admission pass');
    }
  }

  #issuePass(eventId: string, userId: string): AdmissionPass {
    const expiresAt = Date.now() + this.#config.PASS_TTL_SECONDS * 1000;
    return {
      token: this.#tokens.sign({ kind: 'pass', eventId, userId, number: 0, expiresAt }),
      expiresAt: new Date(expiresAt).toISOString(),
    };
  }

  async #advance(eventId: string, joiningUserId?: string) {
    const [number, serving, issued] = (await this.#redis.eval(
      ADVANCE_QUEUE,
      2,
      `queue:{${eventId}}`,
      userKey(eventId, joiningUserId ?? ''),
      this.#config.ADMISSION_RATE_PER_SECOND,
      joiningUserId === undefined ? '0' : '1',
      QUEUE_TTL_SECONDS,
    )) as [number, number, number];
    return { number, serving, issued };
  }

  /** Without Redis there is no shared order, so each instance simply caps how many it admits. */
  #useFallback(): void {
    const second = Math.floor(Date.now() / 1000);
    if (this.#fallback.second !== second) this.#fallback = { second, admitted: 0 };
    if (this.#fallback.admitted >= FALLBACK_PER_SECOND) {
      throw new AppError('OVERLOADED', 'Too many buyers right now. Please try again shortly.');
    }
    this.#fallback.admitted += 1;
  }
}

/** The braces keep one event's keys on the same node when Redis runs as a cluster. */
const userKey = (eventId: string, userId: string) => `queue:{${eventId}}:user:${userId}`;
