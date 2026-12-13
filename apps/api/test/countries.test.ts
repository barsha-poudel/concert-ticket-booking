import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import type { Logger } from '../src/lib/logger.ts';
import { CountryDirectory } from '../src/services/countryDirectory.ts';
import { startServer, type TestServer } from './harness.ts';

const log = { warn: vi.fn() } as unknown as Logger;
const find = async (directory: CountryDirectory, code: string) =>
  (await directory.list()).countries.find((country) => country.code === code);

let server: TestServer;
beforeAll(async () => {
  // Nothing listens here, so this server has to do without the country API.
  server = await startServer(undefined, { COUNTRY_API_URL: 'http://127.0.0.1:9/countries' });
});
afterAll(() => server.app.close());

test('countries carry their capital and time zones, main one first', async () => {
  const directory = new CountryDirectory(async () => new Map([['NP', 'Kathmandu']]), log);
  expect(await find(directory, 'NP')).toEqual({
    code: 'NP',
    name: 'Nepal',
    capital: 'Kathmandu',
    timeZones: ['Asia/Katmandu'],
  });
  expect((await find(directory, 'US'))?.timeZones[0]).toBe('America/New_York');
  expect(await find(directory, 'SU')).toBeUndefined(); // The Soviet Union is a retired code.
});

test('the country API is asked once, however many buyers arrive', async () => {
  const load = vi.fn(async () => new Map([['NP', 'Kathmandu']]));
  const directory = new CountryDirectory(load, log);
  await Promise.all(Array.from({ length: 50 }, () => directory.list()));
  await directory.list();
  expect(load).toHaveBeenCalledTimes(1);
});

test('without the country API the list is still complete, only without capitals', async () => {
  const response = await server.app.inject({ url: '/api/countries' });
  expect(response.statusCode).toBe(200);
  expect(response.headers['cache-control']).toContain('max-age=10,');
  const { countries } = response.json();
  expect(countries.length).toBeGreaterThan(200);
  expect(countries.find((c: { code: string }) => c.code === 'NP')).toMatchObject({
    name: 'Nepal',
    capital: null,
  });
});
