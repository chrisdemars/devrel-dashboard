// The numbers in the leadership report, worked out from the dashboard's own
// data for one period. Pure, so every number in the report is tested.
//
// DevRel attribution activations are the headline. CLI installs are context
// only: they are all installs, never attributed to DevRel.

import { measureWords, signupRate, type MeasureWords } from '../activations/measure';
import type { ActivationsResult } from '../activations/types';
import { breakdown, buckets, pairs, rowsIn, seriesFor, total, type Bucket, type Share } from '../activations/view';
import type { DevrelConfig } from '../config/schema';
import { addDays, daysBetween } from '../dates';
import { describeChange, formatNumber, formatPercent, type Delta } from '../format';
import type { InstallsResult } from '../installs/types';
import { platformSeries, platformTotals, totalInstalls } from '../installs/view';
import { PERIOD_DAYS, launchWeek, previousPeriod, type ReportPeriod } from './period';

export const NOT_ATTRIBUTED = 'All installs, not attributed to DevRel';

export type ActivationsSection =
  | { status: 'missing'; reason: string }
  | {
      status: 'ok';
      total: number;
      /** The 30 days before, or null when the data does not reach back that far. */
      previous: number | null;
      change?: Delta;
      /** Period 1 only: the first week after launch. */
      launchWeek?: { total: number; share: number; days: number };
      /** Later periods: the launch period's total, to compare with. */
      launchPeriod?: number;
      sources: Share[];
      mediums: Share[];
      pairs: (Share & { source: string; medium: string })[];
      /** Activations per day across the period. */
      days: Bucket[];
    };

export interface InstallPlatform {
  label: string;
  /** Installs in the period, or null when the platform has no numbers for it. */
  value: number | null;
  share: number | null;
  /** Why there is no number. */
  note?: string;
  /** Average downloads a day before launch, if known. */
  baseline?: number;
}

export type InstallsSection =
  | { status: 'missing'; reason: string }
  | { status: 'ok'; total: number; platforms: InstallPlatform[]; counted: number };

/** DevRel visits for the period, next to sign-ups, and the share of them that signed up. */
export type VisitsSection =
  | { status: 'missing'; reason: string }
  | { status: 'ok'; total: number; previous: number | null; change?: Delta; rate: number | null };

export interface ReportData {
  org: string;
  period: ReportPeriod;
  /** Where DevRel links lead, e.g. example.com/cli. */
  destination?: string;
  /** What one activation is (a visit or a sign-up) and the tool that counts it. */
  measure: MeasureWords;
  activations: ActivationsSection;
  /** Null when visits are not collected apart from sign-ups. */
  visits: VisitsSection | null;
  installs: InstallsSection;
  /** The "so what" about DevRel, in plain sentences, for the summary page and the headline slide. */
  summary: string[];
  /** One sentence of install context, clearly not DevRel's, or null when there are no install numbers. */
  context: string | null;
}

export interface ReportInput {
  config: DevrelConfig;
  period: ReportPeriod;
  /** Null when the config has no activations section. */
  activations: ActivationsResult | null;
  /** Null when the config has no installs section. */
  installs: InstallsResult | null;
  /** Visits collected apart from sign-ups; null or left out when not collected. */
  visits?: ActivationsResult | null;
}

/** "example.com/cli" from "https://example.com/cli". */
export function shortUrl(url: string): string {
  const parsed = new URL(url);
  const path = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, '');
  return `${parsed.host}${path}`;
}

function activationsSection(result: ActivationsResult | null, period: ReportPeriod, measure: MeasureWords): ActivationsSection {
  if (!result) return { status: 'missing', reason: 'DevRel links are not set up in the config yet.' };
  if (result.status === 'empty') return { status: 'missing', reason: `Not connected yet: no activations have been collected from ${measure.tool}.` };
  if (result.status === 'unsupported') return { status: 'missing', reason: `The "${result.mode}" data mode has no activations.` };
  if (!period.started) return { status: 'missing', reason: 'This period has not started yet.' };

  // Collected with nothing matched yet is a real zero, not missing data.
  const rows = result.status === 'none' ? [] : result.rows;
  const range = { from: period.from, to: period.to };
  const current = rowsIn(rows, range);
  const count = total(current);

  const before = previousPeriod(period);
  const firstDay = rows.reduce<string | null>((min, row) => (min === null || row.date < min ? row.date : min), null);
  const previous = firstDay !== null && firstDay <= before.from ? total(rowsIn(rows, before)) : null;

  const week = launchWeek(period);
  const weekTotal = week ? total(rowsIn(rows, week)) : 0;
  // Later periods compare with the launch period: the first PERIOD_DAYS from launch.
  const launch = period.number !== null && period.number > 1 ? addDays(period.from, -PERIOD_DAYS * (period.number - 1)) : null;
  const launchPeriod = launch ? total(rowsIn(rows, { from: launch, to: addDays(launch, PERIOD_DAYS - 1) })) : undefined;

  return {
    status: 'ok',
    total: count,
    previous,
    change: previous === null ? undefined : describeChange(previous, count),
    launchWeek: week ? { total: weekTotal, share: count > 0 ? weekTotal / count : 0, days: daysBetween(week.from, week.to) + 1 } : undefined,
    launchPeriod,
    sources: breakdown(current, 'source'),
    mediums: breakdown(current, 'medium'),
    pairs: pairs(current),
    days: buckets(rows, range, 'day', 'total', seriesFor('total', rows)),
  };
}

function installsSection(config: DevrelConfig, result: InstallsResult | null, period: ReportPeriod): InstallsSection {
  const installs = config.installs;
  if (!installs || !result) return { status: 'missing', reason: 'Install platforms are not set up in the config.' };
  if (result.status === 'unsupported') return { status: 'missing', reason: `The "${result.mode}" data mode has no installs.` };
  const data = result.status === 'ok' ? result.data : { daily: [], snapshots: [] };
  const series = platformSeries(installs, data);
  if (!period.started) {
    return {
      status: 'ok',
      total: 0,
      counted: 0,
      platforms: series.map((s) => ({ label: s.platform.label, value: null, share: null, note: 'This period has not started yet', baseline: s.baseline })),
    };
  }
  const totals = platformTotals(series, { from: period.from, to: period.to });
  return {
    status: 'ok',
    total: totalInstalls(totals),
    counted: totals.filter((t) => t.value !== null).length,
    platforms: totals.map((t) => ({
      label: t.series.platform.label,
      value: t.value,
      share: t.share,
      note: t.value === null ? (t.series.note ?? 'No data available') : undefined,
      baseline: t.series.baseline,
    })),
  };
}

/** The "so what" sentences: what DevRel achieved this period, in plain language. */
export function summarize(
  activations: ActivationsSection,
  period: ReportPeriod,
  destination?: string,
  measure: MeasureWords = measureWords(undefined),
  visits: VisitsSection | null = null,
): string[] {
  const lines: string[] = [];
  const where = destination ? ` ${measure.preposition} ${destination}` : '';

  if (activations.status === 'missing') {
    lines.push(`DevRel attribution activations: ${activations.reason}`);
  } else {
    const change = activations.change
      ? `, ${activations.change.text} on the 30 days ${period.number === 1 ? 'before launch' : 'before'}`
      : '';
    lines.push(`DevRel links brought ${formatNumber(activations.total)} ${measure.many}${where}${period.complete ? '' : ' so far'}${change}.`);
    if (visits?.status === 'ok') {
      lines.push(
        visits.rate === null
          ? `No visits came through DevRel links${period.complete ? '' : ' yet'}.`
          : `${formatNumber(visits.total)} visits came through DevRel links; ${formatPercent(visits.rate)} of them signed up.`,
      );
    }
    const top = activations.sources[0];
    if (top) lines.push(`${top.label} drove the most: ${formatNumber(top.value)} ${measure.many}, ${formatPercent(top.share)} of the total.`);
    if (activations.launchWeek && activations.total > 0) {
      lines.push(`Launch week alone brought ${formatNumber(activations.launchWeek.total)}, ${formatPercent(activations.launchWeek.share)} of the period.`);
    }
    if (activations.launchPeriod !== undefined && activations.launchPeriod > 0) {
      lines.push(`That is ${formatPercent(activations.total / activations.launchPeriod)} of the launch period's ${formatNumber(activations.launchPeriod)}.`);
    }
  }

  return lines;
}

/** The install context sentence, which always says the installs are not DevRel's. */
export function installsContext(installs: InstallsSection): string | null {
  if (installs.status !== 'ok' || installs.counted === 0) return null;
  return `For context, the CLI was downloaded ${formatNumber(installs.total)} times on the platforms with public numbers. ${NOT_ATTRIBUTED}.`;
}

/** Visits for the period, from the same period maths as activations. */
function visitsSection(result: ActivationsResult | null | undefined, signups: ActivationsSection, period: ReportPeriod, measure: MeasureWords): VisitsSection | null {
  if (!result) return null;
  const section = activationsSection(result, period, measure);
  if (section.status !== 'ok') return { status: 'missing', reason: section.reason.replace('no activations', 'no visits') };
  const signedUp = signups.status === 'ok' ? signups.total : 0;
  return { status: 'ok', total: section.total, previous: section.previous, change: section.change, rate: signupRate(signedUp, section.total) };
}

export function buildReport({ config, period, activations, installs, visits }: ReportInput): ReportData {
  const destination = config.activations ? shortUrl(config.activations.destination) : undefined;
  const measure = measureWords(config.activations);
  const activationsData = activationsSection(activations, period, measure);
  const visitsData = visitsSection(visits, activationsData, period, measure);
  const installsData = installsSection(config, installs, period);
  return {
    org: config.org.name,
    period,
    destination,
    measure,
    activations: activationsData,
    visits: visitsData,
    installs: installsData,
    summary: summarize(activationsData, period, destination, measure, visitsData),
    context: installsContext(installsData),
  };
}
