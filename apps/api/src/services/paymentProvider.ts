import type { PaymentSimulation } from '@tickets/shared';

export type ProviderStatus = 'authorized' | 'declined' | 'captured' | 'voided' | 'not_found';

/**
 * What we need from a payment company. Every call is identified by our payment id, so repeating a
 * call has no further effect. The recovery worker depends on that.
 */
export interface PaymentProvider {
  authorize(id: string, amountCents: number, simulate: PaymentSimulation): Promise<ProviderStatus>;
  getStatus(id: string): Promise<ProviderStatus>;
  /** Takes the authorized money. */
  capture(id: string): Promise<void>;
  /** Gives up the authorization. Also blocks an authorization that arrives later with this id. */
  void(id: string): Promise<void>;
}

/** Talks to the simulated provider in apps/payment-sim, over HTTP like a real one. */
export class HttpPaymentProvider implements PaymentProvider {
  readonly #baseUrl: string;
  readonly #timeoutMs: number;

  constructor(baseUrl: string, timeoutMs: number) {
    this.#baseUrl = baseUrl;
    this.#timeoutMs = timeoutMs;
  }

  async authorize(id: string, amountCents: number, simulate: PaymentSimulation) {
    return this.#call('PUT', `/payments/${id}`, { amountCents, simulate });
  }

  async getStatus(id: string) {
    return this.#call('GET', `/payments/${id}`);
  }

  async capture(id: string) {
    await this.#call('POST', `/payments/${id}/capture`);
  }

  async void(id: string) {
    await this.#call('POST', `/payments/${id}/void`);
  }

  async #call(method: string, path: string, body?: object): Promise<ProviderStatus> {
    const response = await fetch(this.#baseUrl + path, {
      method,
      signal: AbortSignal.timeout(this.#timeoutMs),
      ...(body && {
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    });
    if (!response.ok) throw new Error(`Payment provider answered ${response.status}`);
    const { status } = (await response.json()) as { status: ProviderStatus };
    return status;
  }
}
