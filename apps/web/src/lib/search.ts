/** Ignores accents and upper case, so "sao paulo" finds São Paulo. */
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** True when every word of the query appears somewhere in the texts. */
export function matchesSearch(query: string, ...texts: (string | null)[]): boolean {
  const text = plain(texts.join(' '));
  return plain(query)
    .split(/\s+/)
    .every((word) => text.includes(word));
}
