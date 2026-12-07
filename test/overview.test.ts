import { describe, expect, it } from 'vitest';
import { getOverview } from '@/lib/dashboards/overview';
import { sampleDataFromConfig } from '@/lib/data';
import { daysBetween } from '@/lib/data/dates';
import { createSampleStore } from '@/lib/data/sample/store';
import { parseFilters, type FilterContext } from '@/lib/filters';

const data = sampleDataFromConfig();
const store = createSampleStore(data);
const context: FilterContext = { dataFrom: data.range.from, today: data.range.to, launchDate: data.launchDate };
const launch = { date: data.launchDate, label: 'Launch' };
const overview = (query: string) => getOverview(store, parseFilters(new URLSearchParams(query), context), context, launch);
const kpi = async (query: string, id: string) => (await overview(query)).kpis.find((item) => item.id === id)!;

describe('getOverview', () => {
  it('gives five headline numbers, each with a trend and a "so what" line', async () => {
    const { kpis } = await overview('');
    expect(kpis.map((item) => item.id)).toEqual(['sessions', 'engaged_sessions', 'key_events', 'influenced_pipeline_usd', 'reach']);
    for (const item of kpis) {
      expect(item.value).not.toBe('');
      expect(item.note.length).toBeGreaterThan(10);
      expect(item.trend.length).toBeGreaterThanOrEqual(2);
      expect(item.trend.every(Number.isFinite)).toBe(true);
    }
  });

  it('compares with the baseline by default, per day', async () => {
    const events = await kpi('', 'key_events');
    expect(events.delta).toBeGreaterThan(0);
    expect(events.deltaLabel).toBe('vs baseline, per day');
  });

  it('says a number is new when the baseline has none of it', async () => {
    // Tagged links that only started going out at the launch.
    const late = createSampleStore({ ...data, metricPoints: data.metricPoints.filter((point) => point.date >= data.launchDate) });
    const { kpis } = await getOverview(late, parseFilters(new URLSearchParams(''), context), context, launch);
    const visits = kpis.find((item) => item.id === 'sessions')!;
    expect(visits.delta).toBeUndefined();
    expect(visits.detail).toBe('New since the baseline.');
  });

  it('compares with the previous period of the same length without "per day"', async () => {
    expect((await kpi('range=month&compare=previous', 'sessions')).deltaLabel).toBe('vs previous period');
  });

  it('shows progress for numbers with a target and says so for those without', async () => {
    const visits = await kpi('compare=target', 'sessions');
    expect(visits.delta).toBeUndefined();
    expect(visits.progress).toBeGreaterThan(0);
    expect(visits.detail).toMatch(/^\d{4}-Q\d: .+ of .+ \(\d+%\), (on track|behind pace|target met)$/);
    expect((await kpi('compare=target', 'engaged_sessions')).detail).toMatch(/^No target set for/);
    expect((await kpi('compare=target', 'reach')).detail).toBe('Targets are not set for this number.');
  });

  it('applies the tag filter to reach only', async () => {
    const [all, blog] = [await overview(''), await overview('tags=blog')];
    const value = (result: typeof all, id: string) => result.kpis.find((item) => item.id === id)!.value;
    expect(value(blog, 'reach')).not.toBe(value(all, 'reach'));
    expect(value(blog, 'sessions')).toBe(value(all, 'sessions'));
    expect(all.kpis.filter((item) => item.tagged).map((item) => item.id)).toEqual(['reach']);
  });

  it('changes every number with the date range', async () => {
    const [all, month] = [await overview(''), await overview('range=month')];
    all.kpis.forEach((item, i) => expect(month.kpis[i].value).not.toBe(item.value));
  });

  it('handles filters that match nothing', async () => {
    const empty = await overview('range=custom&from=2020-01-01&to=2020-01-31&tags=no-such-tag');
    expect(empty.kpis.find((item) => item.id === 'reach')).toMatchObject({ value: '0', note: 'No activities match these filters.' });
    expect(empty.kpis.find((item) => item.id === 'sessions')).toMatchObject({ value: '0', note: 'No visits from DevRel links in this period.' });
    expect(empty.kpis.find((item) => item.id === 'influenced_pipeline_usd')?.value).toBe('$0');
  });

  it('counts the days to or since the launch', async () => {
    expect((await overview('')).launch).toEqual({ ...launch, daysAway: daysBetween(data.range.to, data.launchDate) });
    expect((await getOverview(store, parseFilters({}, context), context)).launch).toBeUndefined();
  });

  it('summarizes the data sources by status', async () => {
    const { sources } = await overview('');
    expect(sources.total).toBe(data.sourceStatuses.length);
    expect(sources.byStatus.reduce((sum, row) => sum + row.count, 0)).toBe(sources.total);
    expect(sources.byStatus.every((row) => row.count > 0)).toBe(true);
  });
});
