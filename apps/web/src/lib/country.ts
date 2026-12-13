import type { Country } from '@tickets/shared';

/** Two "regional indicator" letters, which devices draw as a flag. */
export const flagOf = (code: string) =>
  String.fromCodePoint(...[...code].map((letter) => 0x1f1a5 + letter.charCodeAt(0)));

/** In a country with several time zones, the device knows best which one the buyer is in. */
export function timeZoneOf(country: Country): string {
  const device = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return country.timeZones.find((zone) => zone === device) ?? country.timeZones[0] ?? device;
}

/** "Nepal", or "United States (New York time)" where the country alone is not clear enough. */
export function placeName(country: Country): string {
  if (country.timeZones.length === 1) return country.name;
  const city = timeZoneOf(country).split('/').at(-1)?.replaceAll('_', ' ') ?? '';
  return `${country.name} (${CURRENT_SPELLING[city] ?? city} time)`;
}

/** Time zone ids keep old names for compatibility. */
const CURRENT_SPELLING: Record<string, string> = {
  Kiev: 'Kyiv',
  Godthab: 'Nuuk',
  Calcutta: 'Kolkata',
};
