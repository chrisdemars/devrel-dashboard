// Installs per platform, and what the installs page shows, read from the URL.
// Everything here is pure, so it is tested without a server.
//
//   /installs?range=30d&interval=week
//
// A platform with no public data, or none collected yet, has no number at
// all: it is never drawn or counted as 0.

import { DEFAULT_VIEW, INTERVALS, RANGES, previousRange, resolveRange, type DayRange, type Interval, type RangeOption } from '../activations/view';
import { addDays, weekStart, eachDay } from '../dates';
import { formatDay, formatShortDay } from '../format';
import { isDailySource, type InstallsConfig, type InstallsData, type Platform } from './types';

export interface InstallsView {
  range: RangeOption;
  interval: Interval;
}

export const DEFAULT_INSTALLS_VIEW: InstallsView = { range: DEFAULT_VIEW.range, interval: DEFAULT_VIEW.interval };

type Params = Record<string, string | string[] | undefined>;

function pick<T extends string>(params: Params, key: string, options: readonly T[], fallback: T): T {
  const raw = params[key];
  const value = Array.isArray(raw) ? raw[0] : raw;
  return options.includes(value as T) ? (value as T) : fallback;
}

/** The view in the URL. Anything missing or unknown takes its default. */
export function parseInstallsView(params: Params): InstallsView {
  return {
    range: pick(params, 'range', RANGES, DEFAULT_INSTALLS_VIEW.range),
    interval: pick(params, 'interval', INTERVALS, DEFAULT_INSTALLS_VIEW.interval),
  };
}

/** A link to the view with `change` applied. Defaults are left out. */
export function installsViewHref(view: InstallsView, change: Partial<InstallsView>, pathname = '/installs'): string {
  const next = { ...view, ...change };
  const params = new URLSearchParams();
  for (const key of ['range', 'interval'] as const) {
    if (next[key] !== DEFAULT_INSTALLS_VIEW[key]) params.set(key, next[key]);
  }
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}

export type PlatformStatus =
  /** Numbers from `since` on. */
  | 'ok'
  /** The platform has public numbers, but not enough has been collected yet. */
  | 'pending'
  /** The platform publishes no statistics. */
  | 'none';

export interface PlatformSeries {
  platform: Platform;
  status: PlatformStatus;
  /** Installs per day, from `since` on, oldest first. */
  rows: { date: string; count: number }[];
  /** The first day with numbers. */
  since?: string;
  /** Why there is no number, for 'pending' and 'none'. */
  note?: string;
  /** Average downloads a day before launch, when a launch date is set and days before it were collected. */
  baseline?: number;
  /** Position in the chart palette, by config order, so a platform keeps its color. Null for 'none'. */
  colorIndex: number | null;
}

/** The changes between consecutive snapshots of a running total, each on the later day. A drop counts as 0. */
export function snapshotDeltas(snapshots: { date: string; total: number }[]): { date: string; count: number }[] {
  const sorted = [...snapshots].sort((a, b) => a.date.localeCompare(b.date));
  return sorted.slice(1).map((snapshot, i) => ({ date: snapshot.date, count: Math.max(0, snapshot.total - sorted[i].total) }));
}

const SOURCE_NAMES = { npm: 'npm', pypi: 'PyPI', 'docker-hub': 'Docker Hub', 'github-releases': 'GitHub' } as const;

/** Each platform's installs per day, in config order. */
export function platformSeries(config: InstallsConfig, data: InstallsData): PlatformSeries[] {
  let color = 0;
  return config.platforms.map((platform): PlatformSeries => {
    const { source } = platform;
    if (source.type === 'none') {
      return { platform, status: 'none', rows: [], note: source.reason ?? 'No public data', colorIndex: null };
    }
    const colorIndex = color++;

    // Per package: its days with numbers.
    const perPackage = source.packages
      .map((pkg) =>
        isDailySource(source.type)
          ? data.daily.filter((row) => row.platform === platform.id && row.package === pkg).map(({ date, count }) => ({ date, count }))
          : snapshotDeltas(data.snapshots.filter((row) => row.platform === platform.id && row.package === pkg)),
      )
      .filter((rows) => rows.length > 0);

    const collecting = isDailySource(source.type)
      ? 'Not collected yet'
      : `Collecting: ${SOURCE_NAMES[source.type]} gives a running total, so daily numbers start after the second daily snapshot`;
    if (perPackage.length === 0) return { platform, status: 'pending', rows: [], note: collecting, colorIndex };

    // Count from the first day every package has numbers, so no day is missing a package.
    const covered = perPackage.map((rows) => rows.reduce((min, row) => (row.date < min ? row.date : min), rows[0].date)).sort().at(-1)!;
    const sums = new Map<string, number>();
    for (const rows of perPackage) {
      for (const row of rows) if (row.date >= covered) sums.set(row.date, (sums.get(row.date) ?? 0) + row.count);
    }
    const all = [...sums].map(([date, count]) => ({ date, count })).sort((a, b) => a.date.localeCompare(b.date));
    if (!config.launch) return { platform, status: 'ok', rows: all, since: covered, colorIndex };

    // After launch only the days from launch on count; the days before set the baseline.
    const baseline = prelaunchBaseline(all, covered, config.launch);
    const rows = all.filter((row) => row.date >= config.launch!);
    if (rows.length === 0) {
      return { platform, status: 'pending', rows: [], baseline, colorIndex, note: covered > config.launch ? collecting : 'No numbers since launch yet' };
    }
    return { platform, status: 'ok', rows, since: covered > config.launch ? covered : config.launch, baseline, colorIndex };
  });
}

/** How many days before launch the baseline averages. */
export const BASELINE_DAYS = 30;

/**
 * Average downloads a day in the BASELINE_DAYS before launch, when no real
 * user could have installed: the platform's background of testing, CI,
 * mirrors and scanners. Days before the first download (before the package
 * was published) are left out. Undefined when no day before launch has any.
 */
export function prelaunchBaseline(rows: { date: string; count: number }[], covered: string, launch: string): number | undefined {
  const first = rows.find((row) => row.count > 0 && row.date >= covered)?.date;
  if (!first) return undefined;
  const from = addDays(launch, -BASELINE_DAYS);
  const start = first > from ? first : from;
  if (start >= launch) return undefined;
  const days = eachDay(start, addDays(launch, -1)).length;
  const sum = rows.reduce((acc, row) => (row.date >= start && row.date < launch ? acc + row.count : acc), 0);
  return sum / days;
}

/** True before the launch day starts, at 00:00 UTC. */
export function isPrelaunch(config: InstallsConfig, day: string): boolean {
  return config.launch !== undefined && day < config.launch;
}

/**
 * The days a range covers. "All time" starts on the first day any platform
 * has numbers, and no range starts before launch.
 */
export function installsRange(range: RangeOption, lastDay: string, series: PlatformSeries[], launch?: string): DayRange {
  const days = resolveRange(range, lastDay, series.flatMap((s) => (s.since ? [{ date: s.since }] : [])));
  return launch && days.from < launch && launch <= lastDay ? { from: launch, to: days.to } : days;
}

export interface PlatformTotal {
  series: PlatformSeries;
  /** Installs in the range, or null when the platform has no numbers for it. */
  value: number | null;
  /** Part of the total of the platforms with numbers, 0 to 1. */
  share: number | null;
  /** True when the platform's numbers start after the range does. */
  partial: boolean;
}

function sumIn(series: PlatformSeries, { from, to }: DayRange): number | null {
  if (series.status !== 'ok' || !series.since || series.since > to) return null;
  return series.rows.reduce((sum, row) => (row.date >= from && row.date <= to ? sum + row.count : sum), 0);
}

/** Each platform's installs in the range and its share of the total, in config order. */
export function platformTotals(series: PlatformSeries[], range: DayRange): PlatformTotal[] {
  const values = series.map((s) => sumIn(s, range));
  const sum = values.reduce<number>((acc, value) => acc + (value ?? 0), 0);
  return series.map((s, i) => ({
    series: s,
    value: values[i],
    share: values[i] === null ? null : sum > 0 ? values[i]! / sum : 0,
    partial: values[i] !== null && s.since! > range.from,
  }));
}

/** Installs across every platform with numbers. */
export function totalInstalls(totals: PlatformTotal[]): number {
  return totals.reduce((sum, t) => sum + (t.value ?? 0), 0);
}

/**
 * Total installs in the period before `range`, for a like-for-like change.
 * Undefined unless every platform with numbers covers that whole period.
 */
export function previousTotal(series: PlatformSeries[], range: DayRange): number | undefined {
  const counted = series.filter((s) => s.status === 'ok');
  const previous = previousRange(range);
  if (counted.length === 0 || counted.some((s) => s.since! > previous.from)) return undefined;
  return counted.reduce((sum, s) => sum + (sumIn(s, previous) ?? 0), 0);
}

export interface InstallsBucket {
  start: string;
  label: string;
  period: string;
  /** Installs per platform id. A platform without numbers for this period has no entry. */
  values: Record<string, number>;
}

/** Installs per day or per week across the range, per platform with numbers. */
export function installBuckets(series: PlatformSeries[], range: DayRange, interval: Interval): InstallsBucket[] {
  const keyOf = (day: string) => (interval === 'week' ? weekStart(day) : day);
  const counted = series.filter((s) => s.status === 'ok');
  const starts = [...new Set(eachDay(range.from, range.to).map(keyOf))];

  const byStart = new Map<string, InstallsBucket>(
    starts.map((start) => {
      const last = interval === 'week' ? addDays(start, 6) : start;
      const covered = counted.filter((s) => s.since! <= last);
      return [
        start,
        {
          start,
          label: formatShortDay(start),
          period: interval === 'week' ? `Week of ${formatDay(start)}` : formatDay(start),
          values: Object.fromEntries(covered.map((s) => [s.platform.id, 0])),
        },
      ];
    }),
  );

  for (const s of counted) {
    for (const row of s.rows) {
      if (row.date < range.from || row.date > range.to) continue;
      const bucket = byStart.get(keyOf(row.date));
      if (bucket && s.platform.id in bucket.values) bucket.values[s.platform.id] += row.count;
    }
  }
  return [...byStart.values()];
}

/** Where a platform's numbers come from, in a few words. */
export function sourceLabel(platform: Platform): string {
  const { source } = platform;
  switch (source.type) {
    case 'npm':
      return 'npm downloads API, daily downloads (includes automated)';
    case 'pypi':
      return 'pypistats.org, daily downloads that report an OS';
    case 'docker-hub':
      return 'Docker Hub pull count, compared day to day';
    case 'github-releases':
      return 'GitHub release downloads, compared day to day';
    case 'none':
      return 'No public statistics';
  }
}

/** The packages, images or repos counted for a platform. */
export function sourcePackages(platform: Platform): string[] {
  return platform.source.type === 'none' ? [] : platform.source.packages;
}
