// Collects DevRel activations into data/activations.json: sign-ups from
// HubSpot when activations.hubspot is set in the config, else visits from GA4.
//
//   npm run collect               GA4: the last 7 days, or the last 365 on the first run
//   npm run collect -- --days 90  GA4: the last 90 days
//
// HubSpot sign-ups are recounted in full on every run, so --days does not apply.
// With activations.hubspot.visits, HubSpot visits for the last 365 days are
// also recounted into data/visits.json.
//
// GA4 needs GA4_PROPERTY_ID and GOOGLE_APPLICATION_CREDENTIALS in .env (see
// src/lib/activations/ga4.ts); HubSpot needs HUBSPOT_ACCESS_TOKEN (see
// src/lib/activations/hubspot.ts). Run it daily or hourly, by hand or on a schedule.

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { collectGa4, replaceDays } from '../src/lib/activations/ga4';
import { collectHubspot, hubspotSearch, redactToken } from '../src/lib/activations/hubspot';
import { collectHubspotVisits, hubspotTraffic } from '../src/lib/activations/hubspot-visits';
import type { ActivationsConfig } from '../src/lib/activations/links';
import { ACTIVATIONS_FILE, VISITS_FILE, readActivationsFile } from '../src/lib/activations/local';
import type { ActivationRow } from '../src/lib/activations/types';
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

/** How far back HubSpot visits are recounted on each run. */
const VISIT_DAYS = 365;

async function save(rows: ActivationRow[], name = ACTIVATIONS_FILE) {
  const file = path.join(process.cwd(), name);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify({ updated: new Date().toISOString(), rows }, null, 2)}\n`);
}

async function fromHubspot(activations: ActivationsConfig) {
  const token = process.env.HUBSPOT_ACCESS_TOKEN?.trim();
  if (!token) fail('set HUBSPOT_ACCESS_TOKEN in .env to your HubSpot private app token.');
  if (daysOption() !== undefined) console.warn('collect: --days is ignored: HubSpot sign-ups are recounted in full.');

  const { rows, undated, total } = await collectHubspot(hubspotSearch(token), activations);
  await save(rows);

  const signups = rows.reduce((sum, row) => sum + row.count, 0);
  const skipped = undated > 0 ? ` ${undated} without a sign-up date were skipped.` : '';
  console.log(`collect: ${signups} DevRel sign-ups from HubSpot (${total} contacts matched).${skipped} Saved to ${ACTIVATIONS_FILE}.`);

  if (activations.hubspot?.visits) {
    const to = today();
    const from = addDays(to, -(VISIT_DAYS - 1));
    const visits = await collectHubspotVisits(hubspotTraffic(token), activations.campaign, from, to);
    await save(visits, VISITS_FILE);
    const count = visits.reduce((sum, row) => sum + row.count, 0);
    console.log(`collect: ${count} DevRel visits from HubSpot from ${from} to ${to}. Saved to ${VISITS_FILE}.`);
  }
}

async function fromGa4(activations: ActivationsConfig) {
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
  await save(replaceDays(stored?.rows ?? [], collected, from, to));

  const sessions = collected.reduce((sum, row) => sum + row.count, 0);
  console.log(`collect: ${sessions} DevRel sessions from ${from} to ${to}. Saved to ${ACTIVATIONS_FILE}.`);
}

async function main() {
  const activations = config.activations;
  if (!activations) fail('add an "activations" section to config/devrel.config.ts first.');
  await (activations.hubspot ? fromHubspot(activations) : fromGa4(activations));
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  fail(`request failed: ${redactToken(message)}`);
});
