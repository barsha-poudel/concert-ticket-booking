import { execFileSync } from 'node:child_process';
import { type Browser, expect, type Page, test } from '@playwright/test';
import pg from 'pg';

const DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgres://tickets:tickets@127.0.0.1:55432/tickets';

/** Deletes all bookings in the local demo database and puts the event back on sale. */
function resetEvent(...args: string[]) {
  execFileSync('node', ['apps/api/src/db/reset.ts', ...args], {
    env: { ...process.env, DATABASE_URL },
  });
}

async function query(sql: string) {
  const client = new pg.Client({ connectionString: DATABASE_URL });
  await client.connect();
  const { rows } = await client.query(sql);
  await client.end();
  return rows;
}

async function openAs(browser: Browser, user: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto('/');
  await page.getByLabel('Booking as').selectOption({ label: user });
  return page;
}

async function add(page: Page, tier: string, quantity: number) {
  for (let i = 0; i < quantity; i++) {
    await page.getByRole('button', { name: `Add one ${tier} ticket` }).click();
  }
}

const reserve = (page: Page) => page.getByRole('button', { name: 'Reserve tickets' }).click();
const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { name });

test.beforeEach(() => resetEvent());

test('buy tickets in several tiers', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('20 of 20 left')).toBeVisible();
  await expect(page.getByText('19:30 in Lisbon')).toBeVisible();
  await expect(page.getByText('03:30 your time')).toBeVisible(); // Tokyo, the next day

  await add(page, 'VIP', 2);
  await add(page, 'General Admission', 3);
  await expect(page.getByText('$230').first()).toBeVisible();
  await reserve(page);

  await expect(heading(page, 'Your tickets are on hold')).toBeVisible();
  await expect(page.getByRole('timer')).toHaveText(/^(5:00|4:5\d)$/);
  await expect(page.getByText('VIP-002')).toBeVisible();

  await page.reload(); // The hold survives a refresh.
  await page.getByRole('button', { name: 'Pay $230' }).click();

  await expect(heading(page, 'You are going to see Paper Comets')).toBeVisible();
  await expect(page.getByText('GA-003')).toBeVisible();

  await page.getByRole('button', { name: 'Book more tickets' }).click();
  await expect(page.getByText('18 of 20 left')).toBeVisible();
});

test('two people want the last VIP ticket', async ({ browser }) => {
  resetEvent('--vip', '1');
  const [ana, kenji] = [
    await openAs(browser, 'Ana in Lisbon'),
    await openAs(browser, 'Kenji in Tokyo'),
  ];
  for (const page of [ana, kenji]) {
    await expect(page.getByText('Only 1 of 1 left')).toBeVisible();
    await add(page, 'VIP', 1);
  }

  await Promise.all([reserve(ana), reserve(kenji)]);

  const held = (page: Page) => heading(page, 'Your tickets are on hold');
  const missed = (page: Page) => page.getByText('Someone was faster');
  for (const page of [ana, kenji]) await expect(held(page).or(missed(page))).toBeVisible();

  const anaWon = await held(ana).isVisible();
  const [winner, loser] = anaWon ? [ana, kenji] : [kenji, ana];
  await expect(missed(loser)).toBeVisible();

  // The winner lets go, and the ticket goes to the other person.
  await winner.getByRole('button', { name: 'Release tickets' }).click();
  await expect(heading(winner, 'Tickets released')).toBeVisible();
  await expect(loser.getByText('Only 1 of 1 left')).toBeVisible();
  await reserve(loser);
  await loser.getByRole('button', { name: 'Pay $100' }).click();
  await expect(heading(loser, /You are going to see/)).toBeVisible();
});

test('a declined card can be retried', async ({ page }) => {
  await page.goto('/');
  await add(page, 'Front Row', 1);
  await reserve(page);
  await page.getByLabel('Card is declined').check();
  await page.getByRole('button', { name: 'Pay $50' }).click();
  await expect(page.getByText('Your card was declined')).toBeVisible();

  await page.getByLabel('Payment works').check();
  await page.getByRole('button', { name: 'Pay $50' }).click();
  await expect(heading(page, /You are going to see/)).toBeVisible();
});

test('a bank timeout is resolved without paying twice', async ({ page }) => {
  await page.goto('/');
  await add(page, 'General Admission', 1);
  await reserve(page);
  await page.getByLabel('Bank does not answer').check();
  await page.getByRole('button', { name: 'Pay $10' }).click();

  await expect(page.getByText('Checking your payment')).toBeVisible();
  await expect(heading(page, /You are going to see/)).toBeVisible({ timeout: 25_000 });
  expect(await query('SELECT status FROM payments')).toEqual([{ status: 'captured' }]);
});

test('an expired hold is explained and the tickets go back on sale', async ({ page }) => {
  await page.goto('/');
  await add(page, 'VIP', 1);
  await reserve(page);
  await expect(heading(page, 'Your tickets are on hold')).toBeVisible();

  await query(`UPDATE bookings SET hold_expires_at = now() + interval '2 seconds'`);
  await query(
    `UPDATE tickets SET hold_expires_at = now() + interval '2 seconds' WHERE status = 'held'`,
  );
  await page.reload();

  await expect(heading(page, 'Your hold has expired')).toBeVisible();
  await page.getByRole('button', { name: 'Choose tickets again' }).click();
  await expect(page.getByText('20 of 20 left')).toBeVisible();
});

test('a crowd sends the buyer to the waiting room, then straight to checkout', async ({ page }) => {
  await page.goto('/');
  const eventId = 'paper-comets-lisbon-2027';
  const run = Date.now();
  await Promise.all(
    Array.from({ length: 400 }, (_, i) =>
      page.request.post(`/api/events/${eventId}/queue`, {
        headers: { 'x-user-id': `crowd-${run}-${i}` },
      }),
    ),
  );

  await add(page, 'General Admission', 1);
  await reserve(page);

  await expect(heading(page, 'You are in line')).toBeVisible();
  await expect(heading(page, 'Your tickets are on hold')).toBeVisible({ timeout: 30_000 });
});

test('a lost response does not create a second booking', async ({ page }) => {
  await page.goto('/');
  let dropped = false;
  await page.route('**/bookings', async (route) => {
    if (dropped) return route.continue();
    dropped = true;
    await route.fetch(); // The server does the work...
    await route.abort(); // ...but the answer never reaches the browser.
  });
  await add(page, 'VIP', 2);
  await reserve(page);

  await expect(heading(page, 'Your tickets are on hold')).toBeVisible();
  expect(await query('SELECT count(*)::int AS bookings FROM bookings')).toEqual([{ bookings: 1 }]);
});
