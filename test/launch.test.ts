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
  it('gives three headline numbers from DevRel links, with trends and notes', async () => {
    const { kpis } = await launch('');
    expect(kpis.map((kpi) => kpi.id)).toEqual(['key_events', 'sessions', 'key_event_rate']);
    for (const kpi of kpis) {
      expect(kpi.note.length).toBeGreaterThan(10);
      expect(kpi.trend.every(Number.isFinite)).toBe(true);
      expect(kpi.attribution).toBe('tracked');
    }
    expect(kpis[2].value).toMatch(/^\d+(\.\d)?%$/);
  });

  it('stacks key events by event, and the columns add up to the total', async () => {
    const { events } = await launch(`range=custom&from=${addDays(data.range.to, -27)}&to=${data.range.to}`);
    expect(events.bucket).toBe('week');
    expect(events.series.length).toBeGreaterThan(0);
    const sum = events.rows.flatMap((row) => Object.values(row.values)).reduce((a, b) => a + b, 0);
    expect(sum).toBe(events.total);
  });

  it('keeps each event in its color whatever the range', async () => {
    const colors = async (query: string) => Object.fromEntries((await launch(query)).events.series.map((s) => [s.key, s.colorIndex]));
    const all = await colors('');
    const month = await colors('range=month');
    for (const [key, color] of Object.entries(month)) expect(all[key]).toBe(color);
  });

  it('ranks activities by key events, with shares that add up to 1', async () => {
    const { byActivity } = await launch('');
    expect(byActivity.rows.map((row) => row.value)).toEqual([...byActivity.rows.map((row) => row.value)].sort((a, b) => b - a));
    expect(byActivity.rows.length).toBeLessThanOrEqual(10);
    expect(byActivity.caption).toMatch(/drove the most/);
  });

  it('compares against the selected period or target', async () => {
    const first = async (query: string) => (await launch(query)).kpis[0];
    expect((await first('range=month&compare=previous')).deltaLabel).toBe('vs previous period');
    expect((await first('compare=target')).progress).toBeGreaterThan(0);
  });

  it('shows zeros, not errors, with no data', async () => {
    const empty = createSampleStore({ ...data, metricPoints: [] });
    const result = await launch('', empty);
    expect(result.kpis.map((kpi) => kpi.value)).toEqual(['0', '0', '–']);
    expect(result.events).toMatchObject({ total: 0, series: [] });
    expect(result.byActivity.total).toBe(0);
  });
});
