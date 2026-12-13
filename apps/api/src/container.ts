import type { Config } from './config.ts';
import { createPool } from './db/pool.ts';
import type { Logger } from './lib/logger.ts';
import { createRedis } from './lib/redis.ts';
import { TokenSigner } from './lib/tokens.ts';
import { BookingService } from './services/bookingService.ts';
import { CountryDirectory, worldBankCapitals } from './services/countryDirectory.ts';
import { HttpPaymentProvider, type PaymentProvider } from './services/paymentProvider.ts';
import { PaymentService } from './services/paymentService.ts';
import { createRateLimiter } from './services/rateLimiter.ts';
import { WaitingRoom } from './services/waitingRoom.ts';

/** Requests per user, per action, per 10 seconds. */
const RATE_LIMIT = 20;

/** Connects the pieces. The API, the worker and the tests all start from here. */
export async function createContainer(config: Config, log: Logger, provider?: PaymentProvider) {
  const pool = createPool(config);
  const redis = createRedis(config.REDIS_URL);
  await redis.connect().catch((error) => log.warn({ err: error }, 'starting without Redis'));

  return {
    pool,
    bookings: new BookingService(pool, config.HOLD_SECONDS),
    payments: new PaymentService(
      pool,
      provider ?? new HttpPaymentProvider(config.PAYMENT_PROVIDER_URL, config.PAYMENT_TIMEOUT_MS),
      log,
    ),
    waitingRoom: new WaitingRoom(redis, new TokenSigner(config.TOKEN_SECRET), config, log),
    countries: new CountryDirectory(worldBankCapitals(config.COUNTRY_API_URL), log),
    rateLimit: createRateLimiter(redis, RATE_LIMIT),
    async close() {
      redis.disconnect();
      await pool.end();
    },
  };
}
