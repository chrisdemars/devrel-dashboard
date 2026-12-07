// What the activations chart shows, read from the URL, and the numbers behind
// it. Everything here is pure, so it is tested without a server.
//
//   /?range=30d&interval=week&split=source
//
// Defaults are never written to the URL, so the default view has no query string.

import { addDays, daysBetween, eachDay, weekStart } from '../dates';
import { formatDay, formatShortDay } from '../format';
import type { ActivationRow } from './types';

export const RANGES = ['30d', '90d', '365d', 'all'] as const;
export const INTERVALS = ['day', 'week'] as const;
export const SPLITS = ['total', 'source', 'medium'] as const;

export type RangeOption = (typeof RANGES)[number];
export type Interval = (typeof INTERVALS)[number];
export type Split = (typeof SPLITS)[number];

export interface View {
  range: RangeOption;
  interval: Interval;
  split: Split;
}

export const DEFAULT_VIEW: View = { range: '90d', interval: 'day', split: 'total' };

export const RANGE_LABELS: Record<RangeOption, string> = { '30d': '30 days', '90d': '90 days', '365d': '12 months', all: 'All time' };
export const INTERVAL_LABELS: Record<Interval, string> = { day: 'Daily', week: 'Weekly' };
export const SPLIT_LABELS: Record<Split, string> = { total: 'Total', source: 'By source', medium: 'By medium' };

/** How many sources or mediums get their own color in the chart. The rest are grouped as "Other". */
export const MAX_SERIES = 5;
export const OTHER = 'Other';

type Params = Record<string, string | string[] | undefined>;

function pick<T extends string>(params: Params, key: string, options: readonly T[], fallback: T): T {
  const raw = params[key];
  const value = Array.isArray(raw) ? raw[0] : raw;
  return options.includes(value as T) ? (value as T) : fallback;
}

/** The view in the URL. Anything missing or unknown takes its default. */
export function parseView(params: Params): View {
  return {
    range: pick(params, 'range', RANGES, DEFAULT_VIEW.range),
    interval: pick(params, 'interval', INTERVALS, DEFAULT_VIEW.interval),
    split: pick(params, 'split', SPLITS, DEFAULT_VIEW.split),
  };
}

/** A link to the view with `change` applied. Defaults are left out. */
export function viewHref(view: View, change: Partial<View>, pathname = '/'): string {
  const next = { ...view, ...change };
  const params = new URLSearchParams();
  for (const key of ['range', 'interval', 'split'] as const) {
    if (next[key] !== DEFAULT_VIEW[key]) params.set(key, next[key]);
  }
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}

export interface DayRange {
  from: string;
  to: string;
}

/** The days a range covers, ending `lastDay`. "All time" starts on the first day with data. */
export function resolveRange(range: RangeOption, lastDay: string, rows: { date: string }[]): DayRange {
  if (range === 'all') {
    const first = rows.reduce((min, row) => (row.date < min ? row.date : min), lastDay);
    return { from: first, to: lastDay };
  }
  const days = Number.parseInt(range, 10);
  return { from: addDays(lastDay, -(days - 1)), to: lastDay };
}

/** The period of the same length just before `range`. */
export function previousRange({ from, to }: DayRange): DayRange {
  const days = daysBetween(from, to) + 1;
  return { from: addDays(from, -days), to: addDays(from, -1) };
}

export function rowsIn(rows: ActivationRow[], { from, to }: DayRange): ActivationRow[] {
  return rows.filter((row) => row.date >= from && row.date <= to);
}

export function total(rows: ActivationRow[]): number {
  return rows.reduce((sum, row) => sum + row.count, 0);
}

export interface Share {
  label: string;
  value: number;
  /** Part of the total, 0 to 1. */
  share: number;
}

function withShares(entries: [string, number][]): Share[] {
  const sum = entries.reduce((acc, [, value]) => acc + value, 0);
  return entries
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([label, value]) => ({ label, value, share: sum > 0 ? value / sum : 0 }));
}

/** Activations per source or per medium, largest first. */
export function breakdown(rows: ActivationRow[], key: 'source' | 'medium'): Share[] {
  const sums = new Map<string, number>();
  for (const row of rows) sums.set(row[key], (sums.get(row[key]) ?? 0) + row.count);
  return withShares([...sums]);
}

/** Activations per source and medium pair, largest first. */
export function pairs(rows: ActivationRow[]): (Share & { source: string; medium: string })[] {
  const sums = new Map<string, { source: string; medium: string; value: number }>();
  for (const row of rows) {
    const label = `${row.source} / ${row.medium}`;
    const entry = sums.get(label) ?? { source: row.source, medium: row.medium, value: 0 };
    entry.value += row.count;
    sums.set(label, entry);
  }
  return withShares([...sums].map(([label, { value }]) => [label, value])).map((entry) => ({ ...entry, ...sums.get(entry.label)! }));
}

export interface Series {
  key: string;
  label: string;
  /** Position in the chart palette, or null for "Other" (drawn in the neutral color). */
  colorIndex: number | null;
}

/**
 * The series to draw. Colors follow the source or medium, not its place in
 * the current range: they are handed out by all-time size, so changing the
 * range never repaints a series. Past MAX_SERIES the rest share "Other".
 */
export function seriesFor(split: Split, allRows: ActivationRow[]): Series[] {
  if (split === 'total') return [{ key: 'total', label: 'Activations', colorIndex: 0 }];
  const ranked = breakdown(allRows, split);
  const series: Series[] = ranked.slice(0, MAX_SERIES).map(({ label }, i) => ({ key: label, label, colorIndex: i }));
  if (ranked.length > MAX_SERIES) series.push({ key: OTHER, label: OTHER, colorIndex: null });
  return series;
}

export interface Bucket {
  /** First day of the bucket. */
  start: string;
  /** Axis label, e.g. "Dec 7". */
  label: string;
  /** Tooltip heading, e.g. "Dec 7, 2026" or "Week of Dec 1, 2026". */
  period: string;
  values: Record<string, number>;
}

/** Activations per day or per week across the whole range, with empty buckets filled in as 0. */
export function buckets(rows: ActivationRow[], range: DayRange, interval: Interval, split: Split, series: Series[]): Bucket[] {
  const keyOf = (day: string) => (interval === 'week' ? weekStart(day) : day);
  const starts = [...new Set(eachDay(range.from, range.to).map(keyOf))];
  const named = new Set(series.map((s) => s.key));

  const byStart = new Map<string, Bucket>(
    starts.map((start) => [
      start,
      {
        start,
        label: formatShortDay(start),
        period: interval === 'week' ? `Week of ${formatDay(start)}` : formatDay(start),
        values: Object.fromEntries(series.map((s) => [s.key, 0])),
      },
    ]),
  );

  for (const row of rowsIn(rows, range)) {
    const bucket = byStart.get(keyOf(row.date));
    if (!bucket) continue;
    const name = split === 'total' ? 'total' : row[split];
    const key = named.has(name) ? name : OTHER;
    if (key in bucket.values) bucket.values[key] += row.count;
  }
  return [...byStart.values()];
}
