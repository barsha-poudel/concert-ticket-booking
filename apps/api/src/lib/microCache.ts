/**
 * Remembers the result of `load` per key for a short time. Requests that arrive while it is
 * loading share the same promise, so a burst of readers causes one database query.
 */
export function microCache<T>(
  ttlMs: number,
  load: (key: string) => Promise<T>,
): (key: string) => Promise<T> {
  const entries = new Map<string, { value: Promise<T>; staleAt: number }>();

  return (key) => {
    const hit = entries.get(key);
    if (hit && hit.staleAt > Date.now()) return hit.value;

    if (entries.size >= 1000) entries.clear(); // Keys come from URLs, so keep the map bounded.
    const value = load(key);
    const entry = { value, staleAt: Number.POSITIVE_INFINITY };
    entries.set(key, entry);
    value.then(
      () => {
        entry.staleAt = Date.now() + ttlMs;
      },
      () => entries.delete(key), // Never cache a failure.
    );
    return value;
  };
}
