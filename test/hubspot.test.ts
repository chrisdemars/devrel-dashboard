import { describe, expect, test } from 'vitest';
import {
  collectHubspot,
  hubspotDay,
  hubspotRequest,
  hubspotRows,
  hubspotSearch,
  redactToken,
  type HubspotSearch,
  type HubspotSearchResponse,
} from '../src/lib/activations/hubspot';
import type { ActivationsConfig } from '../src/lib/activations/links';
import { measureOf, measureWords } from '../src/lib/activations/measure';
import { buildReport } from '../src/lib/report/build';
import { reportPeriod } from '../src/lib/report/period';
import { parseConfig } from '../src/lib/config/schema';

const config: ActivationsConfig = {
  destination: 'https://example.com/cli/',
  campaign: 'Launch',
  marker: { key: 'team', value: 'DR' },
  exclude: [],
  hubspot: {
    properties: { date: 'signup_date', source: 'signup_source', medium: 'signup_medium', campaign: 'signup_campaign', team: 'signup_team' },
    visits: false,
    excludeEmailDomains: [],
  },
};

const contact = (date: string | null, source: string | null, medium: string | null) => ({
  properties: { signup_date: date, signup_source: source, signup_medium: medium, signup_campaign: 'launch', signup_team: 'dr' },
});

describe('the HubSpot search', () => {
  test('asks for contacts whose team is the marker value or whose campaign is the DevRel campaign, lowercase', () => {
    expect(hubspotRequest(config)).toEqual({
      filterGroups: [
        { filters: [{ propertyName: 'signup_team', operator: 'IN', values: ['dr'] }] },
        { filters: [{ propertyName: 'signup_campaign', operator: 'IN', values: ['launch'] }] },
      ],
      properties: ['signup_date', 'signup_source', 'signup_medium', 'signup_campaign', 'signup_team'],
      sorts: [{ propertyName: 'signup_date', direction: 'ASCENDING' }],
      limit: 200,
    });
  });

  test('asks only for the five configured properties: no names or emails', () => {
    expect(hubspotRequest(config).properties).toHaveLength(5);
  });

  test('leaves out excluded email domains in HubSpot, without asking for emails', () => {
    const request = hubspotRequest({ ...config, hubspot: { ...config.hubspot!, excludeEmailDomains: ['example.com', 'example.org'] } });
    const notStaff = [
      { propertyName: 'email', operator: 'NOT_CONTAINS_TOKEN', value: '*@example.com' },
      { propertyName: 'email', operator: 'NOT_CONTAINS_TOKEN', value: '*@example.org' },
    ];
    expect(request.filterGroups).toEqual([
      { filters: [{ propertyName: 'signup_team', operator: 'IN', values: ['dr'] }, ...notStaff] },
      { filters: [{ propertyName: 'signup_campaign', operator: 'IN', values: ['launch'] }, ...notStaff] },
    ]);
    expect(request.properties).not.toContain('email');
  });

  test('excluded email domains are tidied, checked and capped at five', () => {
    const parse = (excludeEmailDomains: string[]) =>
      parseConfig({
        org: { name: 'Acme' },
        activations: {
          destination: 'https://example.com/cli/',
          campaign: 'launch',
          marker: { key: 'team', value: 'dr' },
          hubspot: { properties: { date: 'd', source: 's', medium: 'm', campaign: 'c', team: 't' }, excludeEmailDomains },
        },
      }).activations?.hubspot?.excludeEmailDomains;
    expect(parse([' @Example.COM '])).toEqual(['example.com']);
    expect(() => parse(['not a domain'])).toThrow(/example.com/);
    expect(() => parse(['a.com', 'b.com', 'c.com', 'd.com', 'e.com', 'f.com'])).toThrow();
  });

  test('passes the page cursor on', () => {
    expect(hubspotRequest(config, 'abc').after).toBe('abc');
  });
});

describe('HubSpot contacts', () => {
  test('sign-up dates as days, whatever form HubSpot sends', () => {
    expect(hubspotDay('2026-12-07')).toBe('2026-12-07');
    expect(hubspotDay('2026-12-07T23:30:00.000Z')).toBe('2026-12-07');
    expect(hubspotDay(String(Date.UTC(2026, 11, 7)))).toBe('2026-12-07');
    expect(hubspotDay('')).toBeNull();
    expect(hubspotDay(null)).toBeNull();
    expect(hubspotDay('soon')).toBeNull();
  });

  test('become one sign-up each, merged by day, source and medium; undated ones are skipped', () => {
    const response: HubspotSearchResponse = {
      results: [
        contact('2026-12-07', 'LinkedIn', 'social'),
        contact('2026-12-07', 'linkedin', 'Social'),
        contact('2026-12-08', null, null),
        contact(null, 'x', 'social'),
      ],
    };
    expect(hubspotRows(config, response)).toEqual({
      rows: [
        { date: '2026-12-07', source: 'linkedin', medium: 'social', count: 2 },
        { date: '2026-12-08', source: '(not set)', medium: '(not set)', count: 1 },
      ],
      undated: 1,
    });
  });

  test('every page is fetched', async () => {
    const cursors: (string | undefined)[] = [];
    const search: HubspotSearch = async (request) => {
      cursors.push(request.after);
      return request.after
        ? { total: 2, results: [contact('2026-12-08', 'x', 'social')] }
        : { total: 2, results: [contact('2026-12-07', 'x', 'social')], paging: { next: { after: 'next' } } };
    };
    const result = await collectHubspot(search, config);
    expect(cursors).toEqual([undefined, 'next']);
    expect(result.rows.map((r) => r.date)).toEqual(['2026-12-07', '2026-12-08']);
    expect(result.total).toBe(2);
  });

  test('more matches than the search can return is an error, not a silent undercount', async () => {
    await expect(collectHubspot(async () => ({ total: 10_001, results: [] }), config)).rejects.toThrow(/more than its search can return/);
  });
});

describe('the HubSpot request', () => {
  test('sends the token as a bearer token to the contacts search', async () => {
    let seen: { url: string; init?: RequestInit } | undefined;
    const fetcher = (async (url: string, init?: RequestInit) => {
      seen = { url, init };
      return new Response(JSON.stringify({ total: 0, results: [] }), { status: 200 });
    }) as typeof fetch;
    await hubspotSearch('secret', fetcher)(hubspotRequest(config));
    expect(seen?.url).toBe('https://api.hubapi.com/crm/v3/objects/contacts/search');
    expect((seen?.init?.headers as Record<string, string>).authorization).toBe('Bearer secret');
  });

  test('errors never repeat the token', async () => {
    const fetcher = (async () =>
      new Response(JSON.stringify({ message: 'This oauth-token (pat-na1-abc123) does not have proper permissions!' }), { status: 403 })) as typeof fetch;
    await expect(hubspotSearch('pat-na1-abc123-def', fetcher)(hubspotRequest(config))).rejects.toThrow(
      'HubSpot answered 403: This oauth-token (<token>) does not have proper permissions!',
    );
    expect(redactToken('pat-eu1-0f-9a')).toBe('<token>');
  });
});

describe('the words around the numbers', () => {
  test('sign-ups with HubSpot, visits without', () => {
    expect(measureOf(config).many).toBe('sign-ups');
    expect(measureOf({ ...config, hubspot: undefined }).many).toBe('visits');
    expect(measureOf(config).definition('example.com/cli')).toBe('Each activation is a sign-up that came through a DevRel link to example.com/cli.');
  });

  test('the report says sign-ups and HubSpot', () => {
    const full = parseConfig({ org: { name: 'Acme' }, activations: config });
    const period = reportPeriod('2026-12-01', '2027-01-08');
    const report = buildReport({
      config: full,
      period,
      activations: { status: 'ok', rows: [{ date: '2026-12-02', source: 'linkedin', medium: 'social', count: 3 }] },
      installs: null,
    });
    expect(report.measure).toEqual(measureWords(config));
    expect(report.summary[0]).toMatch(/^DevRel links brought 3 sign-ups via example\.com\/cli/);
    expect(report.summary[1]).toBe('linkedin drove the most: 3 sign-ups, 100% of the total.');

    const empty = buildReport({ config: full, period, activations: { status: 'empty' }, installs: null });
    expect(empty.activations).toEqual({ status: 'missing', reason: 'Not connected yet: no activations have been collected from HubSpot.' });
  });
});
