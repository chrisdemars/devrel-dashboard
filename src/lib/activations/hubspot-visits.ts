// DevRel visits from HubSpot's traffic analytics: sessions whose utm_campaign
// is the DevRel campaign, by day. HubSpot does not return the links' exact
// utm_source and utm_medium for visits; it groups them by its own channel
// (social, email, other, ...) and then a label (e.g. "LinkedIn" or
// "test / test"). Those are stored as medium and source.
//
// Needs the private app's business-intelligence scope, on a HubSpot plan
// with traffic analytics API access. Turn on with activations.hubspot.visits.
//
// Three kinds of request, all to /analytics/v2/reports/utm-campaigns/:
//   total, drilled into the campaign:            the channels
//   total, drilled into each channel:            the labels
//   daily, drilled into each channel, filtered:  visits per day and label

import { HUBSPOT_API, redactToken } from './hubspot';
import { mergeRows } from './local';
import type { ActivationRow } from './types';

export interface TrafficBreakdown {
  breakdown?: string;
  visits?: number;
}

export interface TrafficTotal {
  offset?: number;
  total?: number;
  breakdowns?: TrafficBreakdown[];
}

/** Day (YYYY-MM-DD) to breakdowns. */
export type TrafficDaily = Record<string, TrafficBreakdown[]>;

/** Fetches one report path (after /analytics/v2/reports/) and returns its JSON. */
export type TrafficGet = (pathAndQuery: string) => Promise<unknown>;

const PAGE_SIZE = 100;

/** HubSpot wants 20261207 for 2026-12-07. */
const compact = (day: string) => day.replaceAll('-', '');
/** Labels per daily request, so the URL stays short. */
const FILTER_CHUNK = 25;

interface Query {
  from: string;
  to: string;
  drill: string[];
  filters?: string[];
  offset?: number;
}

/** The path and query for one utm-campaigns report. */
export function trafficPath(kind: 'total' | 'daily', { from, to, drill, filters = [], offset }: Query): string {
  const params = new URLSearchParams({ start: compact(from), end: compact(to) });
  drill.forEach((value, i) => params.append(`d${i + 1}`, value));
  for (const value of filters) params.append('f', value);
  if (kind === 'total') {
    params.set('limit', String(PAGE_SIZE));
    params.set('offset', String(offset ?? 0));
  }
  return `utm-campaigns/${kind}?${params.toString()}`;
}

/** Every breakdown name at one drill level, across all pages. */
async function names(get: TrafficGet, query: Omit<Query, 'offset'>): Promise<string[]> {
  const found: string[] = [];
  let offset = 0;
  for (;;) {
    const page = (await get(trafficPath('total', { ...query, offset }))) as TrafficTotal;
    const breakdowns = page.breakdowns ?? [];
    for (const b of breakdowns) if (b.breakdown && (b.visits ?? 0) > 0) found.push(b.breakdown);
    const next = page.offset ?? offset + breakdowns.length;
    if (breakdowns.length === 0 || next >= (page.total ?? 0) || next <= offset) break;
    offset = next;
  }
  return [...new Set(found)];
}

/** Daily visits as rows: source is the label, medium the channel. */
export function trafficRows(daily: TrafficDaily, channel: string): ActivationRow[] {
  const rows = Object.entries(daily).flatMap(([date, breakdowns]) =>
    (breakdowns ?? []).map((b) => ({ date, source: b.breakdown, medium: channel, count: b.visits ?? 0 })),
  );
  return mergeRows(rows).filter((row) => row.count > 0);
}

/** Every DevRel visit from `from` to `to`, by day, label (source) and channel (medium). */
export async function collectHubspotVisits(get: TrafficGet, campaign: string, from: string, to: string): Promise<ActivationRow[]> {
  const rows: ActivationRow[] = [];
  for (const channel of await names(get, { from, to, drill: [campaign] })) {
    const labels = await names(get, { from, to, drill: [campaign, channel] });
    for (let i = 0; i < labels.length; i += FILTER_CHUNK) {
      const filters = labels.slice(i, i + FILTER_CHUNK);
      const daily = (await get(trafficPath('daily', { from, to, drill: [campaign, channel], filters }))) as TrafficDaily;
      rows.push(...trafficRows(daily, channel));
    }
  }
  return mergeRows(rows);
}

/** Reads reports with a private app token. */
export function hubspotTraffic(token: string, fetcher: typeof fetch = fetch): TrafficGet {
  return async (pathAndQuery) => {
    const response = await fetcher(`${HUBSPOT_API}/analytics/v2/reports/${pathAndQuery}`, {
      headers: { authorization: `Bearer ${token}` },
    });
    if (!response.ok) {
      let message = response.statusText;
      try {
        message = ((await response.json()) as { message?: string }).message ?? message;
      } catch {
        // Keep the status text.
      }
      throw new Error(`HubSpot traffic analytics answered ${response.status}: ${redactToken(message)}`);
    }
    return response.json();
  };
}
