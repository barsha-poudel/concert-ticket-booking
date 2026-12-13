export const BASE_URL = process.env.BASE_URL ?? 'http://localhost:8080';
export const EVENT_ID = 'paper-comets-lisbon-2027';

interface Options {
  method?: string;
  userId?: string;
  headers?: Record<string, string>;
  body?: unknown;
}

export async function api(path: string, { method, userId, headers, body }: Options = {}) {
  const response = await fetch(BASE_URL + path, {
    method: method ?? 'GET',
    headers: {
      ...(userId && { 'x-user-id': userId }),
      ...(body !== undefined && { 'content-type': 'application/json' }),
      ...headers,
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  // biome-ignore lint/suspicious/noExplicitAny: demo scripts read whatever comes back.
  return { status: response.status, data: (await response.json().catch(() => null)) as any };
}

/** Keeps asking while the server says it is too busy, like the web app does. */
export async function apiWithRetry(path: string, options?: Options) {
  for (let attempt = 1; ; attempt++) {
    const response = await api(path, options);
    if (response.status < 500 || attempt === 10) return response;
    await new Promise((resolve) => setTimeout(resolve, 500 + Math.random() * 1000));
  }
}

/** Runs `work` for 0..count-1, at most `size` at a time. */
export async function inBatches<T>(count: number, size: number, work: (i: number) => Promise<T>) {
  const results: T[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, count) }, async () => {
      while (next < count) {
        const i = next++;
        results[i] = await work(i);
      }
    }),
  );
  return results;
}
