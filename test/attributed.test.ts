import { describe, expect, it } from 'vitest';
import { attributedActivities } from '@/lib/dashboards/attributed';
import type { MetricPoint } from '@/lib/data/types';

const visit = (date: string, campaign: string, value: number, channel = 'linkedin', metric: MetricPoint['metric'] = 'sessions'): MetricPoint => ({
  date,
  metric,
  value,
  source: 'ga4',
  dimensions: { campaign, channel },
});

const points: MetricPoint[] = [
  visit('2026-12-01', 'blog-a', 10),
  visit('2026-12-02', 'blog-a', 5, 'x'),
  visit('2026-12-02', 'blog-a', 4, 'x', 'engaged_sessions'),
  visit('2026-12-03', 'talk-b', 20, 'exampleconf'),
  { date: '2026-12-03', metric: 'key_events', value: 3, source: 'ga4', dimensions: { campaign: 'talk-b', channel: 'exampleconf', event: 'install_click' } },
  // A company-wide total with no activity is never counted.
  { date: '2026-12-03', metric: 'sessions', value: 900, source: 'ga4', dimensions: { channel: 'organic_search' } },
  ...['c', 'd', 'e', 'f', 'g', 'h'].map((name, i) => visit(`2026-12-0${4 + (i % 3)}`, `post-${name}`, 1)),
];
const range = { from: '2026-12-01', to: '2026-12-07' };

describe('attributedActivities', () => {
  const result = attributedActivities(points, range, { tag: 'team=dr', connected: true });

  it('adds up visits, engaged visits and key events per activity, most visits first', () => {
    expect(result.total).toBe(41);
    expect(result.results.slice(0, 2)).toEqual([
      { activity: 'talk-b', visits: 20, engaged: 0, keyEvents: 3, topChannel: 'exampleconf' },
      { activity: 'blog-a', visits: 15, engaged: 4, keyEvents: 0, topChannel: 'linkedin' },
    ]);
    expect(result.caption).toMatch(/^41 visits from links ending with team=dr, across 8 activities\. talk-b brought the most/);
  });

  it('shows six activities and adds the rest up as Other, with colors by when each was first seen', () => {
    expect(result.series.map((s) => s.label)).toHaveLength(7);
    expect(result.series.at(-1)).toMatchObject({ label: 'Other activities', colorIndex: 7 });
    expect(result.series[0]).toMatchObject({ key: 'blog-a', colorIndex: 0 });
    const day = result.rows.find((row) => row.period.startsWith('Dec 3'))!;
    expect(day.values['talk-b']).toBe(20);
    const totals = result.rows.reduce((sum, row) => sum + Object.values(row.values).reduce((a, b) => a + b, 0), 0);
    expect(totals).toBe(41);
  });

  it('a color stays with its activity when the range changes', () => {
    const later = attributedActivities(points, { from: '2026-12-03', to: '2026-12-07' }, { tag: 'team=dr', connected: true });
    expect(later.series.find((s) => s.key === 'talk-b')?.colorIndex).toBe(result.series.find((s) => s.key === 'talk-b')?.colorIndex);
  });

  it('says why the chart is empty', () => {
    expect(attributedActivities([], range, { tag: 'team=dr', connected: false }).empty).toMatch(/Google Analytics isn't connected/);
    expect(attributedActivities([], range, { tag: 'team=dr', connected: true }).empty).toMatch(/No visits from links ending with team=dr/);
  });
});
