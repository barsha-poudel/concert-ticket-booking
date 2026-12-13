import type { Country } from '@tickets/shared';
import type { Logger } from '../lib/logger.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
const RETRY_MS = 60 * 1000;

/** Where most people live, for countries that span several time zones. */
const MAIN_TIME_ZONE: Record<string, string> = {
  AU: 'Australia/Sydney',
  BR: 'America/Sao_Paulo',
  CA: 'America/Toronto',
  CD: 'Africa/Kinshasa',
  CL: 'America/Santiago',
  CN: 'Asia/Shanghai',
  EC: 'America/Guayaquil',
  ES: 'Europe/Madrid',
  FM: 'Pacific/Ponape',
  GL: 'America/Godthab',
  ID: 'Asia/Jakarta',
  KI: 'Pacific/Tarawa',
  MN: 'Asia/Ulaanbaatar',
  MX: 'America/Mexico_City',
  NZ: 'Pacific/Auckland',
  PF: 'Pacific/Tahiti',
  PG: 'Pacific/Port_Moresby',
  PT: 'Europe/Lisbon',
  RU: 'Europe/Moscow',
  UA: 'Europe/Kiev',
  US: 'America/New_York',
};

/** Codes for islands and bases that are part of another country, or have no residents. */
const NOT_COUNTRIES = new Set(['AC', 'AQ', 'CP', 'CQ', 'DG', 'EA', 'IC', 'TA', 'UM']);

/** Capital city by two-letter country code. */
export type LoadCapitals = () => Promise<Map<string, string>>;

/**
 * All countries with their time zones, for buyers anywhere in the world.
 *
 * Names and time zones come from the Unicode data built into Node, so the list is always complete.
 * A public API adds the capitals. It belongs to someone else and may be slow or down, so it is
 * asked at most once a day and the site works without it.
 */
export class CountryDirectory {
  readonly #loadCapitals: LoadCapitals;
  readonly #log: Logger;
  readonly #countries = builtInCountries();
  #capitals: Map<string, string> | null = null;
  #refreshAt = 0;
  #refreshing: Promise<void> | null = null;

  constructor(loadCapitals: LoadCapitals, log: Logger) {
    this.#loadCapitals = loadCapitals;
    this.#log = log;
  }

  async list(): Promise<{ countries: Country[]; complete: boolean }> {
    if (Date.now() >= this.#refreshAt) {
      this.#refreshing ??= this.#refresh().finally(() => {
        this.#refreshing = null;
      });
      // With an older copy at hand, nobody has to wait for the new one.
      if (!this.#capitals) await this.#refreshing;
    }
    return {
      countries: this.#countries.map((country) => ({
        ...country,
        capital: this.#capitals?.get(country.code) ?? null,
      })),
      complete: this.#capitals !== null,
    };
  }

  async #refresh(): Promise<void> {
    try {
      this.#capitals = await this.#loadCapitals();
      this.#refreshAt = Date.now() + DAY_MS;
    } catch (error) {
      this.#log.warn({ err: error }, 'country API unavailable, continuing without it');
      this.#refreshAt = Date.now() + RETRY_MS;
    }
  }
}

/** https://datahelpdesk.worldbank.org/knowledgebase/articles/898590-country-api-queries */
export function worldBankCapitals(url: string): LoadCapitals {
  return async () => {
    const response = await fetch(url, { signal: AbortSignal.timeout(2500) });
    if (!response.ok) throw new Error(`Country API answered ${response.status}`);
    const [, rows] = (await response.json()) as [
      unknown,
      { iso2Code: string; capitalCity: string }[],
    ];
    // The list also has regions such as "Euro area". They have no capital.
    return new Map(
      rows.filter((row) => row.capitalCity).map((row) => [row.iso2Code, row.capitalCity.trim()]),
    );
  };
}

function builtInCountries(): Omit<Country, 'capital'>[] {
  const names = new Intl.DisplayNames('en', { type: 'region', fallback: 'none' });
  const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
  return letters
    .flatMap((first) => letters.map((second) => first + second))
    .flatMap((code) => {
      const locale = new Intl.Locale(`und-${code}`);
      const name = names.of(code);
      const zones = timeZonesOf(locale);
      // Retired codes turn into their successor, for example SU into RU.
      if (!name || zones.length === 0 || locale.region !== code || NOT_COUNTRIES.has(code)) {
        return [];
      }
      const main = MAIN_TIME_ZONE[code];
      return { code, name, timeZones: main ? [...new Set([main, ...zones])] : zones };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

/** Newer than TypeScript's own type definitions. */
function timeZonesOf(locale: Intl.Locale): string[] {
  return (locale as Intl.Locale & { getTimeZones(): string[] | undefined }).getTimeZones() ?? [];
}
