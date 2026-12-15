// Activations from HubSpot: sign-ups through DevRel links. The sign-up flow
// saves the link's utm_source, utm_medium, utm_campaign and marker on the new
// contact; a contact counts when its team property equals the marker's value
// (e.g. dr) or its campaign property equals the DevRel campaign. Only those
// contacts are requested, and only the five configured properties: no names,
// emails or other personal data. Sign-ups at excluded email domains (your own
// company's) are left out by HubSpot's search, so emails never leave HubSpot.
//
// Setup:
//   1. In HubSpot, Settings > Integrations > Private apps: use or create an app
//      with the crm.objects.contacts.read scope (read only is enough).
//   2. In .env: HUBSPOT_ACCESS_TOKEN, the app's access token.
//   3. In the config: activations.hubspot.properties, the contact properties.

import type { ActivationsConfig } from './links';
import { mergeRows } from './local';
import type { ActivationRow } from './types';

export const HUBSPOT_API = 'https://api.hubapi.com';

/** The search endpoint returns at most 200 contacts per page and 10,000 in all. */
const PAGE_SIZE = 200;
const SEARCH_LIMIT = 10_000;

type Properties = NonNullable<ActivationsConfig['hubspot']>['properties'];

export interface HubspotSearchRequest {
  filterGroups: { filters: { propertyName: string; operator: string; value?: string; values?: string[] }[] }[];
  properties: string[];
  sorts: { propertyName: string; direction: 'ASCENDING' }[];
  limit: number;
  after?: string;
}

export interface HubspotSearchResponse {
  total?: number;
  results?: { properties?: Record<string, string | null | undefined> }[];
  paging?: { next?: { after?: string } };
}

export type HubspotSearch = (request: HubspotSearchRequest) => Promise<HubspotSearchResponse>;

function propertiesOf(config: ActivationsConfig): Properties {
  if (!config.hubspot) throw new Error('activations.hubspot is not set in the config.');
  return config.hubspot.properties;
}

/**
 * The search for DevRel sign-ups: team = the marker's value, or campaign = the
 * DevRel campaign, and in both cases an email at none of the excluded domains.
 */
export function hubspotRequest(config: ActivationsConfig, after?: string): HubspotSearchRequest {
  const p = propertiesOf(config);
  // HubSpot matches *@domain against the whole email address.
  const notStaff = (config.hubspot?.excludeEmailDomains ?? []).map((domain) => ({
    propertyName: 'email',
    operator: 'NOT_CONTAINS_TOKEN',
    value: `*@${domain}`,
  }));
  // IN matches string properties without regard to case; HubSpot wants the values lowercase.
  const equals = (propertyName: string, value: string) => ({
    filters: [{ propertyName, operator: 'IN', values: [value.trim().toLowerCase()] }, ...notStaff],
  });
  return {
    filterGroups: [equals(p.team, config.marker.value), equals(p.campaign, config.campaign)],
    properties: [p.date, p.source, p.medium, p.campaign, p.team],
    sorts: [{ propertyName: p.date, direction: 'ASCENDING' }],
    limit: PAGE_SIZE,
    ...(after ? { after } : {}),
  };
}

/** A date property's value as YYYY-MM-DD (UTC): HubSpot sends 2026-12-07, an ISO datetime or milliseconds. */
export function hubspotDay(value: string | null | undefined): string | null {
  const text = (value ?? '').trim();
  if (!text) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const date = /^\d+$/.test(text) ? new Date(Number(text)) : new Date(text);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

/** Contacts as activation rows: one sign-up each, on its sign-up day. Contacts without a sign-up date are skipped. */
export function hubspotRows(config: ActivationsConfig, response: HubspotSearchResponse): { rows: ActivationRow[]; undated: number } {
  const p = propertiesOf(config);
  let undated = 0;
  const rows: { date: string; source?: string | null; medium?: string | null; count: number }[] = [];
  for (const contact of response.results ?? []) {
    const props = contact.properties ?? {};
    const date = hubspotDay(props[p.date]);
    if (!date) {
      undated++;
      continue;
    }
    rows.push({ date, source: props[p.source], medium: props[p.medium], count: 1 });
  }
  return { rows: mergeRows(rows), undated };
}

/** Every DevRel sign-up, by day, source and medium. */
export async function collectHubspot(
  search: HubspotSearch,
  config: ActivationsConfig,
): Promise<{ rows: ActivationRow[]; undated: number; total: number }> {
  const rows: ActivationRow[] = [];
  let undated = 0;
  let total = 0;
  let after: string | undefined;
  do {
    const response = await search(hubspotRequest(config, after));
    const page = hubspotRows(config, response);
    rows.push(...page.rows);
    undated += page.undated;
    total = response.total ?? total;
    after = response.paging?.next?.after;
  } while (after);
  if (total > SEARCH_LIMIT) {
    throw new Error(`HubSpot found ${total} DevRel sign-ups, more than its search can return (${SEARCH_LIMIT}).`);
  }
  return { rows: mergeRows(rows), undated, total };
}

/** HubSpot's errors can quote the start of the token; never pass that on. */
export function redactToken(text: string): string {
  return text.replace(/pat-[\w-]+/g, '<token>');
}

/** Searches contacts with a private app token. */
export function hubspotSearch(token: string, fetcher: typeof fetch = fetch): HubspotSearch {
  return async (request) => {
    const response = await fetcher(`${HUBSPOT_API}/crm/v3/objects/contacts/search`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(request),
    });
    if (!response.ok) {
      let message = response.statusText;
      try {
        message = ((await response.json()) as { message?: string }).message ?? message;
      } catch {
        // Keep the status text.
      }
      throw new Error(`HubSpot answered ${response.status}: ${redactToken(message)}`);
    }
    return (await response.json()) as HubspotSearchResponse;
  };
}
