// Google Analytics 4, DevRel only: visits and key events (product page clicks,
// demo requests, install clicks) from sessions that landed on a page whose
// address carries the DevRel tag ("team=dr" by default), i.e. that started
// from a link made with `npm run utm`. GA4 keeps the landing page with its
// query string, so nothing has to change on the website. Site-wide traffic is
// never asked for, so other teams' work cannot leak in.
//
// Setup:
//   1. Google Cloud console: enable the "Google Analytics Data API" and create
//      a service account. Download its JSON key into ./secrets/ (gitignored).
//   2. GA4 > Admin > Property access management: add the service account's
//      email as a Viewer.
//   3. GA4 > Admin > Property details: copy the numeric Property ID.

import type { protos } from '@google-analytics/data';
import config from '../config';
import { INSTALLER_EXTENSIONS, installDomainPattern, LINK_EVENTS, packageManagerOf } from '../installs';
import { tagPattern } from '../utm';
import { env, listSetting, lookbackDays, type Source } from './core';

type ReportRequest = protos.google.analytics.data.v1beta.IRunReportRequest;
type ReportResponse = protos.google.analytics.data.v1beta.IRunReportResponse;
type Filter = protos.google.analytics.data.v1beta.IFilter;
type FilterExpression = protos.google.analytics.data.v1beta.IFilterExpression;

function rowsToObjects(response: ReportResponse, dims: string[], mets: string[]) {
  return (response.rows ?? []).map((row) => ({
    ...Object.fromEntries(dims.map((d, i) => [d, row.dimensionValues?.[i]?.value ?? ''])),
    ...Object.fromEntries(mets.map((m, i) => [m, Number(row.metricValues?.[i]?.value ?? 0)])),
  }));
}

const ga4: Source = {
  id: 'ga4',
  name: 'Google Analytics 4 (visits from DevRel links)',
  category: 'web',
  setup: [
    'In the Google Cloud console, enable the "Google Analytics Data API" and create a service account. Download its JSON key into ./secrets/ (gitignored).',
    "In GA4 > Admin > Property access management, add the service account's email as a Viewer.",
    'In GA4 > Admin > Property details, copy the numeric Property ID.',
    'Share every link through "npm run utm". Only visits that landed on a link ending with the DevRel tag (attribution.tag, team=dr by default) are counted.',
  ],
  env: [
    { name: 'GA4_PROPERTY_ID', required: true, help: 'Numeric GA4 property ID (Admin > Property details)' },
    { name: 'GOOGLE_APPLICATION_CREDENTIALS', required: true, help: 'Path to the service account JSON key, e.g. ./secrets/ga4-service-account.json' },
    { name: 'GA4_KEY_EVENTS', config: 'ga4.keyEvents', required: false, help: 'Key event names to report, e.g. product_click, demo_request, install_click' },
    { name: 'GA4_INSTALL_EVENTS', config: 'ga4.installEvents', required: false, help: 'Events the site sends for an install button or copied command, e.g. install_click' },
  ],
  async collect() {
    const { BetaAnalyticsDataClient } = await import('@google-analytics/data');
    const client = new BetaAnalyticsDataClient();
    const property = `properties/${env('GA4_PROPERTY_ID')}`;
    const days = lookbackDays();
    const tag = config.attribution.tag;
    const keyEvents = listSetting(ga4, 'GA4_KEY_EVENTS');
    const installEvents = listSetting(ga4, 'GA4_INSTALL_EVENTS');
    const report = (dims: string[], mets: string[], extra?: FilterExpression) =>
      runDevrelReport(client, { property, days, tag, dims, mets, extra });

    // Install clicks: outbound clicks and downloads to a package registry, and any install events.
    const toRegistry: FilterExpression = {
      andGroup: {
        expressions: [
          { filter: { fieldName: 'eventName', inListFilter: { values: LINK_EVENTS } } },
          { filter: { fieldName: 'linkDomain', stringFilter: { matchType: 'PARTIAL_REGEXP', value: installDomainPattern(), caseSensitive: false } } },
        ],
      },
    };
    // Downloads of installers and archives, not PDFs or images.
    const downloads: FilterExpression = {
      andGroup: {
        expressions: [
          { filter: { fieldName: 'eventName', stringFilter: { matchType: 'EXACT', value: 'file_download' } } },
          { filter: { fieldName: 'fileExtension', inListFilter: { values: INSTALLER_EXTENSIONS, caseSensitive: false } } },
        ],
      },
    };
    const ownEvents: FilterExpression[] = installEvents.length
      ? [{ filter: { fieldName: 'eventName', inListFilter: { values: installEvents } } }]
      : [];
    const installFilter: FilterExpression = { orGroup: { expressions: [toRegistry, downloads, ...ownEvents] } };

    const [traffic, events, installs] = await Promise.all([
      report(['date', 'sessionCampaignName', 'sessionSource', 'landingPage'], ['sessions', 'engagedSessions']),
      report(
        ['date', 'sessionCampaignName', 'sessionSource', 'landingPage', 'eventName'],
        ['keyEvents'],
        keyEvents.length ? { filter: { fieldName: 'eventName', inListFilter: { values: keyEvents } } } : undefined,
      ),
      report(['date', 'sessionCampaignName', 'sessionSource', 'landingPage', 'eventName', 'linkDomain'], ['eventCount'], installFilter),
    ]);

    const points = [...ga4Points(traffic, events), ...installPoints(installs, installEvents)];
    const activities = new Set(points.map((point) => point.dimensions.campaign));
    return {
      period: { days },
      metrics: { points, activities: activities.size },
      note: points.length
        ? `${activities.size} DevRel ${activities.size === 1 ? 'activity' : 'activities'} with visits.`
        : `No visits from links ending with "${tag}" yet. Share links made with "npm run utm".`,
    };
  },
};

interface DevrelReport {
  property: string;
  days: number;
  tag: string;
  dims: string[];
  mets: string[];
  extra?: FilterExpression;
}

type Row = Record<string, string | number>;

/** A GA4 report limited to sessions that landed on a page carrying the DevRel tag. */
async function runDevrelReport(
  client: { runReport: (request: ReportRequest) => Promise<[ReportResponse, ...unknown[]]> },
  { property, days, tag, dims, mets, extra }: DevrelReport,
): Promise<Row[]> {
  const devrel: Filter = {
    fieldName: 'landingPagePlusQueryString',
    stringFilter: { matchType: 'PARTIAL_REGEXP', value: tagPattern(tag), caseSensitive: false },
  };
  const request: ReportRequest = {
    property,
    dateRanges: [{ startDate: `${days}daysAgo`, endDate: 'yesterday' }],
    dimensions: dims.map((name) => ({ name })),
    metrics: mets.map((name) => ({ name })),
    dimensionFilter: extra ? { andGroup: { expressions: [{ filter: devrel }, extra] } } : { filter: devrel },
    limit: 100000,
  };
  const [response] = await client.runReport(request);
  return rowsToObjects(response, dims, mets);
}

/** GA4's 20261120 as 2026-11-20. */
const day = (value: string | number) => String(value).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');

/** What GA4 reports when a visit had no utm_campaign. */
const NO_CAMPAIGN = new Set(['', '(not set)', '(direct)', '(organic)', '(referral)', '(none)']);

/**
 * The activity a visit belongs to: its utm_campaign, or the page it landed on
 * when the tagged link had no campaign.
 */
function activityOf(row: Row): string {
  const campaign = String(row.sessionCampaignName ?? '').trim().toLowerCase();
  if (!NO_CAMPAIGN.has(campaign)) return campaign;
  const page = String(row.landingPage ?? '').trim();
  return page && page !== '(not set)' ? page : 'untitled';
}

/**
 * Daily metric points from the DevRel reports: sessions and engaged sessions
 * by activity (stored as `campaign`) and channel (the utm_source), and key
 * events by activity, channel and event. Rows for the same day, activity and
 * channel are added up; rows with nothing in them are left out.
 */
export function ga4Points(traffic: Row[], events: Row[]) {
  type Point = { date: string; metric: string; value: number; dimensions: Record<string, string> };
  const merged = new Map<string, Point>();
  const add = (point: Point) => {
    if (!(point.value > 0)) return;
    const key = JSON.stringify([point.date, point.metric, point.dimensions]);
    const existing = merged.get(key);
    if (existing) existing.value += point.value;
    else merged.set(key, point);
  };
  for (const row of traffic) {
    const dimensions = { campaign: activityOf(row), channel: String(row.sessionSource) };
    add({ date: day(row.date), metric: 'sessions', value: Number(row.sessions), dimensions });
    add({ date: day(row.date), metric: 'engaged_sessions', value: Number(row.engagedSessions), dimensions: { ...dimensions } });
  }
  for (const row of events) {
    add({
      date: day(row.date),
      metric: 'key_events',
      value: Number(row.keyEvents),
      dimensions: { campaign: activityOf(row), channel: String(row.sessionSource), event: String(row.eventName) },
    });
  }
  return [...merged.values()];
}

/**
 * Daily install clicks by activity, channel and package manager, from the
 * install report. Clicks that lead nowhere to install from are left out.
 */
export function installPoints(rows: Row[], installEvents: string[] = []) {
  type Point = { date: string; metric: string; value: number; dimensions: Record<string, string> };
  const merged = new Map<string, Point>();
  for (const row of rows) {
    const packageManager = packageManagerOf(String(row.eventName), String(row.linkDomain ?? ''), installEvents);
    const value = Number(row.eventCount);
    if (!packageManager || !(value > 0)) continue;
    const dimensions = { campaign: activityOf(row), channel: String(row.sessionSource), package_manager: packageManager };
    const point = { date: day(row.date), metric: 'install_clicks', value, dimensions };
    const key = JSON.stringify([point.date, dimensions]);
    const existing = merged.get(key);
    if (existing) existing.value += value;
    else merged.set(key, point);
  }
  return [...merged.values()];
}

export default ga4;
