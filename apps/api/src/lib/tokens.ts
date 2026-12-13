import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Small signed tokens (HMAC-SHA256). Any API instance can check one without a lookup, so the
 * waiting room adds no shared state to the booking path.
 */
export interface TokenClaims {
  kind: 'queue' | 'pass';
  eventId: string;
  userId: string;
  /** Queue number. Only meaningful for queue tokens. */
  number: number;
  /** Unix time in milliseconds. */
  expiresAt: number;
}

export class TokenSigner {
  readonly #secret: string;

  constructor(secret: string) {
    this.#secret = secret;
  }

  sign(claims: TokenClaims): string {
    const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
    return `${payload}.${this.#signature(payload).toString('base64url')}`;
  }

  /** Returns null unless the token is genuine, unexpired and meant for this event and buyer. */
  verify(
    token: string,
    expected: Pick<TokenClaims, 'kind' | 'eventId' | 'userId'>,
  ): TokenClaims | null {
    const [payload, signature] = token.split('.');
    if (!payload || !signature) return null;

    const given = Buffer.from(signature, 'base64url');
    const wanted = this.#signature(payload);
    if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) return null;

    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString()) as TokenClaims;
    const valid =
      claims.kind === expected.kind &&
      claims.eventId === expected.eventId &&
      claims.userId === expected.userId &&
      claims.expiresAt > Date.now();
    return valid ? claims : null;
  }

  #signature(payload: string): Buffer {
    return createHmac('sha256', this.#secret).update(payload).digest();
  }
}
