import type { ErrorCode } from '@tickets/shared';

const STATUS: Record<ErrorCode, number> = {
  VALIDATION_FAILED: 400,
  NOT_FOUND: 404,
  NOT_ENOUGH_TICKETS: 409,
  IDEMPOTENCY_KEY_REUSED: 422,
  PASS_REQUIRED: 403,
  NOT_YOUR_TURN: 409,
  QUEUE_RESET: 409,
  HOLD_EXPIRED: 409,
  PAYMENT_IN_PROGRESS: 409,
  BOOKING_CLOSED: 409,
  RATE_LIMITED: 429,
  OVERLOADED: 503,
  INTERNAL: 500,
};

/** An expected failure that the client can act on. Anything else becomes a 500. */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details: unknown;

  constructor(code: ErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = STATUS[code];
    this.details = details;
  }
}

const UNAVAILABLE_PG_CODES = new Set([
  '53300', // too_many_connections
  '55P03', // lock_not_available (lock_timeout)
  '57014', // query_canceled (statement_timeout)
  '57P01', // admin_shutdown
  '57P03', // cannot_connect_now
  '25006', // read_only_sql_transaction (talking to a demoted primary during failover)
]);

/** True when Postgres is overloaded, restarting or failing over: safe to retry later. */
export function isDatabaseUnavailable(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const code = (error as { code?: string }).code ?? '';
  return (
    UNAVAILABLE_PG_CODES.has(code) ||
    ['ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'EAI_AGAIN', 'ETIMEDOUT', 'EPIPE'].includes(code) ||
    /timeout exceeded when trying to connect|Connection terminated/i.test(error.message)
  );
}
