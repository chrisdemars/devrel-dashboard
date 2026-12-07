import { describe, expect, it } from 'vitest';
import { chartBucketDays, getLaunch, labelFor } from '@/lib/dashboards/launch';
import { sampleDataFromConfig } from '@/lib/data';
import { addDays } from '@/lib/data/dates';
import { createSampleStore } from '@/lib/data/sample/store';
import { parseFilters, type FilterContext } from '@/lib/filters';

const data = sampleDataFromConfig();
const store = createSampleStore(data);
const context: FilterContext = { dataFrom: data.range.from, today: data.range.to, launchDate: data.launchDate };
const launch = (query: string, from = store) => getLaunch(from, parseFilters(new URLSearchParams(query), context), context);

describe('labelFor', () => {
  it('names known channels and tidies the rest', () => {
    expect(labelFor('linkedin')).toBe('LinkedIn');
    expect(labelFor('organic_search')).toBe('Organic search');
    expect(labelFor('')).toBe('Unknown');
  });
});

describe('chartBucketDays', () => {
  it('uses days for short ranges, weeks up to 16 weeks, and 30 days beyond', () => {
    expect(chartBucketDays({ from: '2027-03-01', to: '2027-03-15' })).toBe(1);
    expect(chartBucketDays({ from: '2027-01-01', to: '2027-03-15' })).toBe(7);
    expect(chartBucketDays({ from: '2026-01-01', to: '2026-12-31' })).toBe(30);
  });
});

describe('getLaunch', () => {
  it('leads with install clicks from DevRel links', async () => {
    const { kpis } = await launch('');
    expect(kpis.map((kpi) => kpi.id)).toEqual(['install_clicks', 'sessions', 'install_click_rate']);
    for (const kpi of kpis) {
      expect(kpi.note.length).toBeGreaterThan(10);
      expect(kpi.trend.every(Number.isFinite)).toBe(true);
      expect(kpi.attribution).toBe('tracked');
    }
    expect(kpis[0].note).toMatch(/^npm gets the most/);
    expect(kpis[2].value).toMatch(/^\d+(\.\d)?%$/);
  });

  it('stacks install clicks by package manager, and the columns add up to the total', async () => {
    const { clicks } = await launch(`range=custom&from=${addDays(data.range.to, -27)}&to=${data.range.to}`);
    expect(clicks.bucket).toBe('week');
    expect(clicks.series.map((s) => s.label)).toEqual(['npm', 'Homebrew', 'GitHub', 'Docker Hub', 'Download from the site', 'Install button or copied command']);
    const sum = clicks.rows.flatMap((row) => Object.values(row.values)).reduce((a, b) => a + b, 0);
    expect(sum).toBe(clicks.total);
  });

  it('keeps each package manager in its color whatever the range', async () => {
    const colors = async (query: string) => Object.fromEntries((await launch(query)).clicks.series.map((s) => [s.key, s.colorIndex]));
    expect(await colors('range=month')).toEqual(await colors(''));
    expect((await colors(''))['npm']).toBe(0);
  });

  it('ranks package managers and activities, with shares that add up to 1', async () => {
    const { byPackageManager, byActivity } = await launch('');
    for (const rows of [byPackageManager.rows, byActivity.rows]) {
      expect(rows.map((row) => row.value)).toEqual([...rows.map((row) => row.value)].sort((a, b) => b - a));
    }
    expect(byPackageManager.rows.reduce((sum, row) => sum + row.share, 0)).toBeCloseTo(1);
    expect(byActivity.rows.length).toBeLessThanOrEqual(10);
    expect(byActivity.caption).toMatch(/drove the most/);
  });

  it('compares against the selected period or target', async () => {
    const first = async (query: string) => (await launch(query)).kpis[0];
    expect((await first('range=month&compare=previous')).deltaLabel).toBe('vs previous period');
    expect((await first('compare=target')).progress).toBeGreaterThan(0);
  });

  it('shows zeros before the launch, and says whether analytics is connected', async () => {
    const before = await launch(`range=custom&from=${data.range.from}&to=${addDays(data.launchDate, -1)}`);
    expect(before.kpis[0].value).toBe('0');
    expect(before.clicks).toMatchObject({ total: 0, series: [] });
    expect(before.connected).toBe(true);
    const empty = createSampleStore({ ...data, metricPoints: [], sourceStatuses: [] });
    const result = await launch('', empty);
    expect(result.kpis.map((kpi) => kpi.value)).toEqual(['0', '0', '–']);
    expect(result.connected).toBe(false);
  });
});
