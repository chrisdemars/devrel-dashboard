// Activations from Google Analytics 4: sessions that landed on the
// destination page through a DevRel link. GA4 keeps the landing page with its
// query string, so the marker (team=dr) can be matched there; utm_source,
// utm_medium and utm_campaign arrive as the session's source, medium and
// campaign. Only DevRel-tagged sessions are ever requested.
//
// Setup:
//   1. The GA4 tag must run on the destination page.
//   2. Google Cloud console: enable the "Google Analytics Data API", create a
//      service account and download its JSON key into ./secrets/ (gitignored).
//   3. GA4 > Admin > Property access management: add the service account's
//      email as a Viewer.
//   4. In .env: GA4_PROPERTY_ID (Admin > Property details) and
//      GOOGLE_APPLICATION_CREDENTIALS (the key file's path).

import type { protos } from '@google-analytics/data';
import type { ActivationsConfig } from './links';
import { mergeRows } from './local';
import type { ActivationRow } from './types';

type ReportRequest = protos.google.analytics.data.v1beta.IRunReportRequest;
type ReportResponse = protos.google.analytics.data.v1beta.IRunReportResponse;
type FilterExpression = protos.google.analytics.data.v1beta.IFilterExpression;

export interface Ga4Client {
  runReport(request: ReportRequest): Promise<[ReportResponse, ...unknown[]]>;
}

/** GA4 returns at most this many rows per request. */
const PAGE_SIZE = 10_000;

const DIMENSIONS = ['date', 'sessionSource', 'sessionMedium'];

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** The filter for DevRel sessions: the destination page, the campaign and the marker. */
export function devrelFilter(config: ActivationsConfig): FilterExpression {
  const url = new URL(config.destination);
  const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname;
  const { key, value } = config.marker;
  const exact = (fieldName: string, text: string): FilterExpression => ({
    filter: { fieldName, stringFilter: { matchType: 'EXACT', value: text, caseSensitive: false } },
  });

  return {
    andGroup: {
      expressions: [
        exact('hostName', url.hostname),
        // The path with or without a trailing slash, and nothing after it but a query string.
        {
          filter: {
            fieldName: 'landingPagePlusQueryString',
            stringFilter: {
              matchType: 'FULL_REGEXP',
              value: `${escapeRegExp(path === '/' ? '' : path)}/?(\\?.*)?`,
              caseSensitive: false,
            },
          },
        },
        exact('sessionCampaignName', config.campaign),
        {
          filter: {
            fieldName: 'landingPagePlusQueryString',
            stringFilter: {
              matchType: 'PARTIAL_REGEXP',
              value: `[?&]${escapeRegExp(key)}=${escapeRegExp(value)}(&|#|$)`,
              caseSensitive: false,
            },
          },
        },
      ],
    },
  };
}

/** The report request for one page of DevRel sessions by day, source and medium. */
export function ga4Request(config: ActivationsConfig, propertyId: string, from: string, to: string, offset = 0): ReportRequest {
  return {
    property: `properties/${propertyId}`,
    dateRanges: [{ startDate: from, endDate: to }],
    dimensions: DIMENSIONS.map((name) => ({ name })),
    metrics: [{ name: 'sessions' }],
    dimensionFilter: devrelFilter(config),
    limit: PAGE_SIZE,
    offset,
    keepEmptyRows: false,
  };
}

/** GA4's 20261207 as 2026-12-07. */
function day(value: string): string {
  return value.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
}

/** Turns report rows into activation rows. */
export function ga4Rows(response: ReportResponse): ActivationRow[] {
  return mergeRows(
    (response.rows ?? []).map((row) => ({
      date: day(row.dimensionValues?.[0]?.value ?? ''),
      source: row.dimensionValues?.[1]?.value,
      medium: row.dimensionValues?.[2]?.value,
      count: Number(row.metricValues?.[0]?.value ?? 0),
    })),
  ).filter((row) => row.count > 0);
}

/** Every DevRel session from `from` to `to`, by day, source and medium. */
export async function collectGa4(
  client: Ga4Client,
  config: ActivationsConfig,
  propertyId: string,
  from: string,
  to: string,
): Promise<ActivationRow[]> {
  const rows: ActivationRow[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const [response] = await client.runReport(ga4Request(config, propertyId, from, to, offset));
    rows.push(...ga4Rows(response));
    if (offset + PAGE_SIZE >= Number(response.rowCount ?? 0)) break;
  }
  return mergeRows(rows);
}

/** Collected rows replace stored ones for the days collected; older days are kept. */
export function replaceDays(stored: ActivationRow[], collected: ActivationRow[], from: string, to: string): ActivationRow[] {
  return mergeRows([...stored.filter((row) => row.date < from || row.date > to), ...collected]);
}
