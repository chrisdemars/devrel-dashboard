import { describe, expect, test } from 'vitest';
import { collectGa4, devrelFilter, ga4Request, ga4Rows, replaceDays, type Ga4Client } from '../src/lib/activations/ga4';
import type { ActivationsConfig } from '../src/lib/activations/links';

const config: ActivationsConfig = {
  destination: 'https://example.com/',
  campaign: 'launch',
  marker: { key: 'team', value: 'dr' },
  exclude: [],
};

type Expr = ReturnType<typeof devrelFilter>;

/** Pulls each condition's field and pattern out of the filter. */
function conditions(filter: Expr) {
  return (filter.andGroup?.expressions ?? []).map((e) => ({
    field: e.filter?.fieldName,
    type: e.filter?.stringFilter?.matchType,
    value: e.filter?.stringFilter?.value ?? '',
  }));
}

function regexFor(filter: Expr, type: string): RegExp {
  const { value } = conditions(filter).find((c) => c.type === type)!;
  return type === 'FULL_REGEXP' ? new RegExp(`^(?:${value})$`, 'i') : new RegExp(value, 'i');
}

const response = (rows: [string, string, string, number][], rowCount = rows.length) => ({
  rowCount,
  rows: rows.map(([date, source, medium, sessions]) => ({
    dimensionValues: [{ value: date }, { value: source }, { value: medium }],
    metricValues: [{ value: String(sessions) }],
  })),
});

describe('the GA4 request', () => {
  test('asks only for DevRel sessions: the host, the page, the campaign and the marker', () => {
    expect(conditions(devrelFilter(config))).toEqual([
      { field: 'hostName', type: 'EXACT', value: 'example.com' },
      { field: 'landingPagePlusQueryString', type: 'FULL_REGEXP', value: '/?(\\?.*)?' },
      { field: 'sessionCampaignName', type: 'EXACT', value: 'launch' },
      { field: 'landingPagePlusQueryString', type: 'PARTIAL_REGEXP', value: '[?&]team=dr(&|#|$)' },
    ]);
  });

  test('the page pattern matches the destination with any query string, and nothing else', () => {
    const root = regexFor(devrelFilter(config), 'FULL_REGEXP');
    expect(root.test('/?utm_campaign=launch&team=dr')).toBe(true);
    expect(root.test('/')).toBe(true);
    expect(root.test('/docs?team=dr')).toBe(false);

    const cli = regexFor(devrelFilter({ ...config, destination: 'https://example.com/cli/' }), 'FULL_REGEXP');
    expect(cli.test('/cli?team=dr')).toBe(true);
    expect(cli.test('/cli/?team=dr')).toBe(true);
    expect(cli.test('/client?team=dr')).toBe(false);
  });

  test('the marker pattern needs the exact parameter', () => {
    const marker = regexFor(devrelFilter(config), 'PARTIAL_REGEXP');
    expect(marker.test('/?utm_campaign=launch&team=dr')).toBe(true);
    expect(marker.test('/?team=dr&utm_campaign=launch')).toBe(true);
    expect(marker.test('/?team=drx')).toBe(false);
    expect(marker.test('/?myteam=dr')).toBe(false);
  });

  test('sessions by day, source and medium, for the property and dates', () => {
    const request = ga4Request(config, '123', '2026-12-01', '2026-12-07', 10_000);
    expect(request).toMatchObject({
      property: 'properties/123',
      dateRanges: [{ startDate: '2026-12-01', endDate: '2026-12-07' }],
      dimensions: [{ name: 'date' }, { name: 'sessionSource' }, { name: 'sessionMedium' }],
      metrics: [{ name: 'sessions' }],
      offset: 10_000,
    });
  });
});

describe('GA4 rows', () => {
  test('become activation rows, cleaned up and merged', () => {
    expect(
      ga4Rows(
        response([
          ['20261207', 'LinkedIn', 'social', 3],
          ['20261207', 'linkedin', 'Social', 2],
          ['20261206', '(not set)', '', 1],
          ['20261206', 'x', 'social', 0],
        ]),
      ),
    ).toEqual([
      { date: '2026-12-06', source: '(not set)', medium: '(not set)', count: 1 },
      { date: '2026-12-07', source: 'linkedin', medium: 'social', count: 5 },
    ]);
  });

  test('every page of the report is fetched', async () => {
    const offsets: number[] = [];
    const client: Ga4Client = {
      async runReport(request) {
        offsets.push(Number(request.offset));
        return [request.offset === 0 ? response([['20261201', 'x', 'social', 1]], 15_000) : response([['20261202', 'x', 'social', 2]], 15_000)];
      },
    };
    const rows = await collectGa4(client, config, '123', '2026-12-01', '2026-12-07');
    expect(offsets).toEqual([0, 10_000]);
    expect(rows.map((r) => r.count)).toEqual([1, 2]);
  });

  test('collected days replace stored ones; older days are kept', () => {
    const stored = [
      { date: '2026-11-30', source: 'x', medium: 'social', count: 4 },
      { date: '2026-12-01', source: 'x', medium: 'social', count: 1 },
    ];
    const collected = [{ date: '2026-12-01', source: 'x', medium: 'social', count: 3 }];
    expect(replaceDays(stored, collected, '2026-12-01', '2026-12-07')).toEqual([
      { date: '2026-11-30', source: 'x', medium: 'social', count: 4 },
      { date: '2026-12-01', source: 'x', medium: 'social', count: 3 },
    ]);
  });
});
