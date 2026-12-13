/**
 * Fills the waiting room, so you can see it in the browser.
 * Usage: pnpm demo:crowd [people]
 */
import { api, EVENT_ID, inBatches } from './lib.ts';

const people = Number(process.argv[2] ?? 2000);
const run = Date.now();
await inBatches(people, 200, (i) =>
  api(`/api/events/${EVENT_ID}/queue`, { method: 'POST', userId: `crowd-${run}-${i}` }),
);
console.log(`${people} people joined the line. Reserve a ticket in the browser now.`);
