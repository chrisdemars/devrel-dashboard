import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { NOT_SET, buildLink, linkTemplate, normalizeLabel, parseLink, type ActivationsConfig } from '../src/lib/activations/links';
import { mergeRows, parseActivationsFile, readActivationsFile } from '../src/lib/activations/local';
import { sampleActivations } from '../src/lib/activations/sample';
import type { ActivationRow } from '../src/lib/activations/types';
import {
  DEFAULT_VIEW,
  MAX_SERIES,
  OTHER,
  breakdown,
  buckets,
  pairs,
  parseView,
  previousRange,
  resolveRange,
  rowsIn,
  seriesFor,
  total,
  viewHref,
} from '../src/lib/activations/view';
import { addDays, daysBetween, eachDay, isDay, weekStart } from '../src/lib/dates';
import { describeChange } from '../src/lib/format';
import { parseConfig } from '../src/lib/config/schema';

const config: ActivationsConfig = {
  destination: 'https://example.com/',
  campaign: 'launch',
  marker: { key: 'team', value: 'dr' },
  exclude: [],
};

const row = (date: string, source: string, medium: string, count: number): ActivationRow => ({ date, source, medium, count });

describe('DevRel links', () => {
  test('a link carries the source, medium, campaign and marker', () => {
    expect(buildLink(config, 'LinkedIn', 'Social')).toBe(
      'https://example.com/?utm_source=linkedin&utm_medium=social&utm_campaign=launch&team=dr',
    );
  });

  test('the template shows placeholders for the parts that change', () => {
    expect(linkTemplate(config)).toBe('https://example.com/?utm_source=<source>&utm_medium=<medium>&utm_campaign=launch&team=dr');
  });

  test('a DevRel link is read back to its source and medium', () => {
    expect(parseLink('https://example.com/?utm_source=Reddit&utm_medium=community&utm_campaign=launch&team=dr', config)).toEqual({
      source: 'reddit',
      medium: 'community',
    });
    // Parameter order, a missing trailing slash and letter case don't matter.
    expect(parseLink('https://EXAMPLE.com?team=DR&utm_campaign=Launch&utm_source=x&utm_medium=social', config)).toEqual({
      source: 'x',
      medium: 'social',
    });
  });

  test('a link without a source or medium still counts, as "(not set)"', () => {
    expect(parseLink('https://example.com/?utm_campaign=launch&team=dr', config)).toEqual({ source: NOT_SET, medium: NOT_SET });
  });

  test('links without the campaign or the marker, or to another page, are not DevRel links', () => {
    expect(parseLink('https://example.com/?utm_source=x&utm_campaign=launch', config)).toBeNull();
    expect(parseLink('https://example.com/?utm_source=x&team=dr', config)).toBeNull();
    expect(parseLink('https://example.com/?utm_campaign=other&team=dr', config)).toBeNull();
    expect(parseLink('https://example.com/?utm_campaign=launch&team=marketing', config)).toBeNull();
    expect(parseLink('https://example.com/docs?utm_campaign=launch&team=dr', config)).toBeNull();
    expect(parseLink('https://other.example/?utm_campaign=launch&team=dr', config)).toBeNull();
    expect(parseLink('not a url', config)).toBeNull();
  });

  test('a destination with a path matches with or without a trailing slash', () => {
    const cli = { ...config, destination: 'https://example.com/cli' };
    expect(parseLink('https://example.com/cli/?utm_campaign=launch&team=dr', cli)).not.toBeNull();
    expect(parseLink('https://example.com/?utm_campaign=launch&team=dr', cli)).toBeNull();
  });

  test('labels are lowercased and trimmed; empty ones are "(not set)"', () => {
    expect(normalizeLabel(' LinkedIn ')).toBe('linkedin');
    expect(normalizeLabel('')).toBe(NOT_SET);
    expect(normalizeLabel(null)).toBe(NOT_SET);
  });
});

describe('dates', () => {
  test('day arithmetic', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(daysBetween('2026-12-01', '2026-12-07')).toBe(6);
    expect(eachDay('2026-12-30', '2027-01-01')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01']);
    expect(eachDay('2026-12-02', '2026-12-01')).toEqual([]);
  });

  test('weeks start on Monday', () => {
    expect(weekStart('2026-12-07')).toBe('2026-12-07'); // Monday
    expect(weekStart('2026-12-13')).toBe('2026-12-07'); // Sunday
    expect(weekStart('2026-12-06')).toBe('2026-11-30');
  });

  test('isDay accepts only real dates', () => {
    expect(isDay('2026-02-28')).toBe(true);
    expect(isDay('2026-02-30')).toBe(false);
    expect(isDay('2026-2-1')).toBe(false);
  });
});

describe('the view in the URL', () => {
  test('missing or unknown values take the defaults', () => {
    expect(parseView({})).toEqual(DEFAULT_VIEW);
    expect(parseView({ range: 'forever', interval: 'hour', split: 'color' })).toEqual(DEFAULT_VIEW);
    expect(parseView({ range: ['30d', '90d'], interval: 'week', split: 'source' })).toEqual({
      range: '30d',
      interval: 'week',
      split: 'source',
    });
  });

  test('links leave the defaults out', () => {
    expect(viewHref(DEFAULT_VIEW, {})).toBe('/');
    expect(viewHref(DEFAULT_VIEW, { split: 'medium' })).toBe('/?split=medium');
    expect(viewHref({ ...DEFAULT_VIEW, range: '30d' }, { interval: 'week' })).toBe('/?range=30d&interval=week');
    expect(viewHref({ ...DEFAULT_VIEW, range: '30d' }, { range: DEFAULT_VIEW.range })).toBe('/');
  });
});

describe('activation numbers', () => {
  const rows = [
    row('2026-11-01', 'reddit', 'community', 4),
    row('2026-12-01', 'linkedin', 'social', 5),
    row('2026-12-02', 'linkedin', 'social', 3),
    row('2026-12-02', 'x', 'social', 2),
    row('2026-12-07', 'youtube', 'video', 1),
  ];

  test('ranges end on the last day; "all time" starts at the first data', () => {
    expect(resolveRange('30d', '2026-12-07', rows)).toEqual({ from: '2026-11-08', to: '2026-12-07' });
    expect(resolveRange('all', '2026-12-07', rows)).toEqual({ from: '2026-11-01', to: '2026-12-07' });
    expect(resolveRange('all', '2026-12-07', [])).toEqual({ from: '2026-12-07', to: '2026-12-07' });
  });

  test('the previous period has the same length, just before', () => {
    expect(previousRange({ from: '2026-12-01', to: '2026-12-07' })).toEqual({ from: '2026-11-24', to: '2026-11-30' });
  });

  test('totals, breakdowns and pairs', () => {
    const current = rowsIn(rows, { from: '2026-12-01', to: '2026-12-07' });
    expect(total(current)).toBe(11);
    expect(breakdown(current, 'source')).toEqual([
      { label: 'linkedin', value: 8, share: 8 / 11 },
      { label: 'x', value: 2, share: 2 / 11 },
      { label: 'youtube', value: 1, share: 1 / 11 },
    ]);
    expect(breakdown(current, 'medium').map((s) => [s.label, s.value])).toEqual([
      ['social', 10],
      ['video', 1],
    ]);
    expect(pairs(current)[0]).toMatchObject({ source: 'linkedin', medium: 'social', value: 8 });
  });

  test('daily buckets cover every day of the range, with 0 for quiet days', () => {
    const series = seriesFor('total', rows);
    const days = buckets(rows, { from: '2026-12-01', to: '2026-12-03' }, 'day', 'total', series);
    expect(days.map((b) => [b.start, b.values.total])).toEqual([
      ['2026-12-01', 5],
      ['2026-12-02', 5],
      ['2026-12-03', 0],
    ]);
    expect(days[0]).toMatchObject({ label: 'Dec 1', period: 'Dec 1, 2026' });
  });

  test('weekly buckets start on Monday and split by source', () => {
    const series = seriesFor('source', rows);
    const weeks = buckets(rows, { from: '2026-12-01', to: '2026-12-07' }, 'week', 'source', series);
    expect(weeks.map((b) => b.start)).toEqual(['2026-11-30', '2026-12-07']);
    expect(weeks[0].values).toMatchObject({ linkedin: 8, x: 2, youtube: 0, reddit: 0 });
    expect(weeks[1].values.youtube).toBe(1);
    expect(weeks[0].period).toBe('Week of Nov 30, 2026');
  });

  test('colors follow the source, ranked over all the data, and extra sources share "Other"', () => {
    const many = Array.from({ length: MAX_SERIES + 2 }, (_, i) => row('2026-12-01', `s${i}`, 'social', 100 - i));
    const series = seriesFor('source', many);
    expect(series).toHaveLength(MAX_SERIES + 1);
    expect(series[0]).toEqual({ key: 's0', label: 's0', colorIndex: 0 });
    expect(series.at(-1)).toEqual({ key: OTHER, label: OTHER, colorIndex: null });

    const [bucket] = buckets(many, { from: '2026-12-01', to: '2026-12-01' }, 'day', 'source', series);
    expect(bucket.values[OTHER]).toBe(100 - MAX_SERIES + (100 - MAX_SERIES - 1));
  });

  test('change vs the previous period', () => {
    expect(describeChange(100, 122)).toEqual({ direction: 'up', text: '+22%', tone: 'positive' });
    expect(describeChange(100, 95)).toEqual({ direction: 'down', text: '−5%', tone: 'negative' });
    expect(describeChange(0, 5)).toBeUndefined();
  });
});

describe('sample activations', () => {
  test('a year of data ending on the given day, the same every time', () => {
    const rows = sampleActivations('2026-12-07');
    expect(rows.length).toBeGreaterThan(1000);
    expect(rows.every((r) => r.date >= '2025-12-08' && r.date <= '2026-12-07' && r.count > 0)).toBe(true);
    expect(sampleActivations('2026-12-07')).toEqual(rows);
    // A given day keeps its numbers as the year moves on.
    const day = (list: ActivationRow[]) => list.filter((r) => r.date === '2026-12-01');
    expect(day(sampleActivations('2026-12-08'))).toEqual(day(rows));
  });
});

describe('the activations file', () => {
  test('rows are cleaned up and merged', () => {
    expect(
      mergeRows([
        { date: '2026-12-02', source: 'LinkedIn', medium: 'social', count: 2 },
        { date: '2026-12-01', source: 'x', medium: null, count: 1 },
        { date: '2026-12-02', source: 'linkedin ', medium: 'Social', count: 3 },
      ]),
    ).toEqual([row('2026-12-01', 'x', NOT_SET, 1), row('2026-12-02', 'linkedin', 'social', 5)]);
  });

  test('a valid file is read; an invalid one names the problem', () => {
    const file = parseActivationsFile(
      JSON.stringify({ updated: '2026-12-07T18:00:00Z', rows: [{ date: '2026-12-07', source: 'x', medium: 'social', count: 2 }] }),
    );
    expect(file).toEqual({ updated: '2026-12-07T18:00:00Z', rows: [row('2026-12-07', 'x', 'social', 2)] });
    expect(() => parseActivationsFile(JSON.stringify({ rows: [{ date: '2026-13-01', count: -1 }] }))).toThrow(/rows\.0\.date/);
  });

  test('a missing file means nothing collected yet', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'activations-'));
    try {
      expect(await readActivationsFile(dir)).toBeNull();
      await mkdir(path.join(dir, 'data'));
      await writeFile(path.join(dir, 'data', 'activations.json'), JSON.stringify({ rows: [] }));
      expect(await readActivationsFile(dir)).toEqual({ rows: [], updated: undefined });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('activations config', () => {
  test('is optional, and validated when present', () => {
    expect(parseConfig({ org: { name: 'Acme' } }).activations).toBeUndefined();
    expect(parseConfig({ org: { name: 'Acme' }, activations: config }).activations).toEqual(config);
    expect(() => parseConfig({ org: { name: 'Acme' }, activations: { ...config, destination: 'example.com' } })).toThrow(
      /activations\.destination/,
    );
    expect(() => parseConfig({ org: { name: 'Acme' }, activations: { ...config, marker: { key: 'team' } } })).toThrow(
      /activations\.marker\.value/,
    );
  });
});
