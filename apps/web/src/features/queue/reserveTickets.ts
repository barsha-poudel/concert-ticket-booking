import type { BookingDetails, CreateBookingRequest, QueueTicket } from '@tickets/shared';
import { ApiError, api } from '../../api/client.ts';
import { dropPass, loadPass, savePass } from '../../lib/session.ts';

export interface QueuePosition {
  number: number;
  ahead: number;
  waitSeconds: number;
}

interface ReserveOptions {
  eventId: string;
  userId: string;
  items: CreateBookingRequest['items'];
  signal: AbortSignal;
  /** Called with the current position while waiting, and with null once it is our turn. */
  onQueue: (position: QueuePosition | null) => void;
}

const MAX_TRIES = 4;

/** Gets the buyer through the waiting room if needed, then holds the tickets. */
export async function reserveTickets(options: ReserveOptions): Promise<BookingDetails> {
  const { eventId, userId, items, signal, onQueue } = options;
  // One key for the whole attempt. If an answer gets lost and we send the request again, the
  // server recognises it and returns the same booking instead of holding more tickets.
  const idempotencyKey = crypto.randomUUID();

  for (let attempt = 1; ; attempt++) {
    const pass = loadPass(eventId, userId) ?? (await waitForPass(options));
    onQueue(null);
    try {
      return await withRetry(
        () => api.reserve(eventId, userId, items, pass, idempotencyKey, signal),
        signal,
      );
    } catch (error) {
      const passExpired = error instanceof ApiError && error.code === 'PASS_REQUIRED';
      if (!passExpired || attempt === 2) throw error;
      dropPass(eventId, userId); // Line up once more.
    }
  }
}

async function waitForPass(options: ReserveOptions): Promise<string> {
  const { eventId, userId, signal, onQueue } = options;
  const join = () => withRetry(() => api.joinQueue(eventId, userId, signal), signal);

  let ticket: QueueTicket = await join();
  while (!ticket.pass) {
    const ahead = Math.max(0, ticket.number - ticket.nowServing);
    const waitSeconds = ahead / ticket.admittedPerSecond;
    onQueue({ number: ticket.number, ahead, waitSeconds });

    // People far back ask less often. The answer is the same for everyone, so a CDN can give it.
    await sleep(Math.min(Math.max((waitSeconds * 1000) / 4, 1000), 10_000), signal);
    const status = await api.queueStatus(eventId, signal).catch(ignoreTemporary);
    ticket = { ...ticket, ...status };
    if (ticket.nowServing < ticket.number) continue;

    try {
      ticket.pass = await api.redeemTurn(eventId, userId, ticket.queueToken, signal);
    } catch (error) {
      const code = error instanceof ApiError ? error.code : null;
      if (code === 'QUEUE_RESET') ticket = await join();
      else if (code !== 'NOT_YOUR_TURN') ignoreTemporary(error);
    }
  }
  return savePass(eventId, userId, ticket.pass);
}

async function withRetry<T>(send: () => Promise<T>, signal: AbortSignal): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await send();
    } catch (error) {
      ignoreTemporary(error);
      if (attempt === MAX_TRIES) throw error;
      // The random part keeps thousands of clients from retrying in the same instant.
      await sleep(2 ** attempt * 250 * (0.5 + Math.random()), signal);
    }
  }
}

function ignoreTemporary(error: unknown): undefined {
  if (error instanceof ApiError && error.isTemporary) return undefined;
  throw error;
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true },
    );
  });
}
