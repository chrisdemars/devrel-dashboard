import { describe, expect, test } from 'vitest';
import { collectHubspotVisits, hubspotTraffic, trafficPath, trafficRows, type TrafficGet } from '../src/lib/activations/hubspot-visits';
import { sampleActivations, sampleVisits } from '../src/lib/activations/sample';
import { signupRate } from '../src/lib/activations/measure';
import { parseConfig } from '../src/lib/config/schema';
import { buildReport } from '../src/lib/report/build';
import { reportPeriod } from '../src/lib/report/period';

describe('the traffic report paths', () => {
  test('totals drill into the campaign, page by page', () => {
    expect(trafficPath('total', { from: '2026-12-01', to: '2026-12-09', drill: ['launch'], offset: 100 })).toBe(
      'utm-campaigns/total?start=20261201&end=20261209&d1=launch&limit=100&offset=100',
    );
  });

  test('daily reports drill into a channel and filter by label, encoded', () => {
    expect(trafficPath('daily', { from: '2026-12-01', to: '2026-12-09', drill: ['launch', 'social'], filters: ['LinkedIn', 'test / test'] })).toBe(
      'utm-campaigns/daily?start=20261201&end=20261209&d1=launch&d2=social&f=LinkedIn&f=test+%2F+test',
    );
  });
});

describe('HubSpot visits', () => {
  test('daily breakdowns become rows: label as source, channel as medium', () => {
    expect(
      trafficRows(
        {
          '2026-12-08': [{ breakdown: 'LinkedIn', visits: 2 }],
          '2026-12-09': [
            { breakdown: 'linkedin', visits: 1 },
            { breakdown: 'X', visits: 0 },
          ],
        },
        'social',
      ),
    ).toEqual([
      { date: '2026-12-08', source: 'linkedin', medium: 'social', count: 2 },
      { date: '2026-12-09', source: 'linkedin', medium: 'social', count: 1 },
    ]);
  });

  test('collects every channel and label, following pages', async () => {
    const asked: string[] = [];
    const get: TrafficGet = async (path) => {
      asked.push(path);
      const query = new URLSearchParams(path.split('?')[1]);
      if (path.startsWith('utm-campaigns/total') && !query.get('d2')) {
        // Channels, over two pages.
        return query.get('offset') === '0'
          ? { offset: 1, total: 2, breakdowns: [{ breakdown: 'social', visits: 3 }] }
          : { offset: 2, total: 2, breakdowns: [{ breakdown: 'other', visits: 1 }] };
      }
      if (path.startsWith('utm-campaigns/total')) {
        return query.get('d2') === 'social'
          ? { offset: 1, total: 1, breakdowns: [{ breakdown: 'LinkedIn', visits: 3 }] }
          : { offset: 1, total: 1, breakdowns: [{ breakdown: 'test / test', visits: 1 }] };
      }
      return query.get('d2') === 'social'
        ? { '2026-12-09': [{ breakdown: 'LinkedIn', visits: 3 }] }
        : { '2026-12-09': [{ breakdown: 'test / test', visits: 1 }] };
    };
    expect(await collectHubspotVisits(get, 'launch', '2026-12-01', '2026-12-09')).toEqual([
      { date: '2026-12-09', source: 'linkedin', medium: 'social', count: 3 },
      { date: '2026-12-09', source: 'test / test', medium: 'other', count: 1 },
    ]);
    expect(asked.filter((p) => p.startsWith('utm-campaigns/daily'))).toHaveLength(2);
  });

  test('a campaign with no visits asks once and returns nothing', async () => {
    let calls = 0;
    const rows = await collectHubspotVisits(async () => (calls++, { offset: 0, total: 0, breakdowns: [] }), 'launch', '2026-12-01', '2026-12-09');
    expect(rows).toEqual([]);
    expect(calls).toBe(1);
  });

  test('errors name traffic analytics and never repeat the token', async () => {
    const fetcher = (async () =>
      new Response(JSON.stringify({ message: 'This oauth-token (pat-na1-abc123) does not have proper permissions!' }), { status: 403 })) as typeof fetch;
    await expect(hubspotTraffic('pat-na1-abc123-def', fetcher)('utm-campaigns/total?x=1')).rejects.toThrow(
      'HubSpot traffic analytics answered 403: This oauth-token (<token>) does not have proper permissions!',
    );
  });
});

describe('sample visits', () => {
  test('are many times the sample activations, on the same days', () => {
    const day = '2026-12-09';
    const visits = sampleVisits(day).reduce((sum, row) => sum + row.count, 0);
    const signups = sampleActivations(day).reduce((sum, row) => sum + row.count, 0);
    expect(visits).toBeGreaterThan(signups * 15);
    expect(sampleVisits(day)).toEqual(sampleVisits(day));
  });
});

describe('the share of visits that signed up', () => {
  test('is sign-ups over visits, and nothing when there were no visits', () => {
    expect(signupRate(3, 150)).toBe(0.02);
    expect(signupRate(0, 0)).toBeNull();
  });

  test('the report puts visits and the share next to sign-ups', () => {
    const config = parseConfig({
      org: { name: 'Acme' },
      activations: {
        destination: 'https://example.com/cli/',
        campaign: 'launch',
        marker: { key: 'team', value: 'dr' },
        hubspot: { properties: { date: 'd', source: 's', medium: 'm', campaign: 'c', team: 't' }, visits: true },
      },
    });
    const period = reportPeriod('2026-12-01', '2027-01-08');
    const report = buildReport({
      config,
      period,
      activations: { status: 'ok', rows: [{ date: '2026-12-02', source: 'linkedin', medium: 'social', count: 4 }] },
      visits: { status: 'ok', rows: [{ date: '2026-12-02', source: 'linkedin', medium: 'social', count: 200 }] },
      installs: null,
    });
    expect(report.visits).toMatchObject({ status: 'ok', total: 200, rate: 0.02 });
    expect(report.summary[1]).toBe('200 visits came through DevRel links; 2% of them signed up.');

    const none = buildReport({ config, period, activations: { status: 'none' }, visits: { status: 'empty' }, installs: null });
    expect(none.visits).toEqual({ status: 'missing', reason: 'Not connected yet: no visits have been collected from HubSpot.' });

    const off = buildReport({ config, period, activations: { status: 'none' }, installs: null });
    expect(off.visits).toBeNull();
  });
});

describe('excluded sources', () => {
  test('are left out without regard to case; nothing excluded keeps every row', async () => {
    const { withoutSources } = await import('../src/lib/activations');
    const rows = [
      { date: '2026-12-09', source: 'linkedin', medium: 'social', count: 2 },
      { date: '2026-12-09', source: 'test / test', medium: 'other', count: 1 },
    ];
    expect(withoutSources(rows, ['Test / Test'])).toEqual([rows[0]]);
    expect(withoutSources(rows)).toBe(rows);
  });
});
