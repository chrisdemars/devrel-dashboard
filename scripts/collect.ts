// Collects DevRel activations from GA4 into data/activations.json.
//
//   npm run collect               the last 7 days, or the last 365 on the first run
//   npm run collect -- --days 90  the last 90 days
//
// Needs GA4_PROPERTY_ID and GOOGLE_APPLICATION_CREDENTIALS in .env (see
// src/lib/activations/ga4.ts). Run it daily, by hand or on a schedule.

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { collectGa4, replaceDays } from '../src/lib/activations/ga4';
import { ACTIVATIONS_FILE, readActivationsFile } from '../src/lib/activations/local';
import config from '../src/lib/config';
import { addDays, today } from '../src/lib/dates';

const FIRST_RUN_DAYS = 365;
/** GA4 can still adjust the last few days, so each run fetches them again. */
const REFRESH_DAYS = 7;

function fail(message: string): never {
  console.error(`collect: ${message}`);
  process.exit(1);
}

function daysOption(): number | undefined {
  const at = process.argv.indexOf('--days');
  if (at === -1) return undefined;
  const days = Number(process.argv[at + 1]);
  if (!Number.isInteger(days) || days < 1) fail('--days needs a whole number of days, e.g. --days 90');
  return days;
}

async function main() {
  const activations = config.activations;
  if (!activations) fail('add an "activations" section to config/devrel.config.ts first.');

  const propertyId = process.env.GA4_PROPERTY_ID?.trim();
  if (!propertyId) fail('set GA4_PROPERTY_ID in .env (GA4 > Admin > Property details).');
  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim()) {
    fail('set GOOGLE_APPLICATION_CREDENTIALS in .env to the service account key file, e.g. ./secrets/ga4-service-account.json');
  }

  const stored = await readActivationsFile();
  const days = daysOption() ?? (stored && stored.rows.length > 0 ? REFRESH_DAYS : FIRST_RUN_DAYS);
  const to = today();
  const from = addDays(to, -(days - 1));

  const { BetaAnalyticsDataClient } = await import('@google-analytics/data');
  const collected = await collectGa4(new BetaAnalyticsDataClient(), activations, propertyId, from, to);
  const rows = replaceDays(stored?.rows ?? [], collected, from, to);

  const file = path.join(process.cwd(), ACTIVATIONS_FILE);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify({ updated: new Date().toISOString(), rows }, null, 2)}\n`);

  const sessions = collected.reduce((sum, row) => sum + row.count, 0);
  console.log(`collect: ${sessions} DevRel sessions from ${from} to ${to}. Saved to ${ACTIVATIONS_FILE}.`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  fail(`GA4 request failed: ${message}`);
});
