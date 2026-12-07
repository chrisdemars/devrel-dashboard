// The numbers on the product launch page. Everything comes from visits that
// started from a DevRel link (one ending with the DevRel tag) and the key
// events in those visits, such as clicks to install. Installs themselves can't
// be counted: package managers never say who installed or why.

import type { Attribution } from '../attribution';
import { quarterOf } from '../data/dates';
import type { DataStore, DateRange, MetricName, MetricPoint } from '../data/types';
import { comparisonRange, type FilterContext, type Filters } from '../filters';
import { formatNumber, formatPercent } from '../format';
import { comparePeriods, compareMetric, metricBreakdown, metricBuckets, metricTotal, periodRange, trendBucketDays, type BreakdownRow } from '../metrics';
import { bucketName, chartBucketDays, labelFor, rowLabels, seriesFor, type ChartRow, type ChartSeries } from './shared';
import { standing, type Standing } from './standing';

export { chartBucketDays, labelFor, type ChartRow, type ChartSeries } from './shared';

export interface LaunchKpi extends Standing {
  /** How the number is tied to DevRel. */
  attribution: Attribution;
  id: string;
  label: string;
  value: string;
  trend: number[];
  note: string;
}

export interface Launch {
  kpis: LaunchKpi[];
  /** Key events per period, stacked by event. */
  events: { series: ChartSeries[]; rows: ChartRow[]; total: number; caption: string; bucket: string };
  /** Key events per activity, most first. */
  byActivity: { rows: BreakdownRow[]; total: number; caption: string };
}

export async function getLaunch(store: DataStore, filters: Filters, context: FilterContext): Promise<Launch> {
  const range: DateRange = { from: filters.from, to: filters.to };
  const compareWith = comparisonRange(filters, context);
  const period = quarterOf(filters.to);
  const [points, targets] = await Promise.all([store.getMetricPoints(), store.getTargets()]);

  const total = (metric: MetricName, within: Partial<DateRange> = range) => metricTotal(points, metric, within);
  const trend = (metric: MetricName) => metricBuckets(points, metric, range, trendBucketDays(range)).map((bucket) => bucket.value);
  const targetFor = (metric: MetricName) => targets.find((target) => target.metric === metric && target.period === period)?.value;
  const quarterSoFar = { from: periodRange(period)!.from, to: filters.to };

  const visits = total('sessions');
  const keyEvents = total('key_events');
  const rate = visits > 0 ? keyEvents / visits : undefined;
  const byEvent = metricBreakdown(points, 'key_events', 'event', range);
  const byActivity = metricBreakdown(points, 'key_events', 'campaign', range);

  function countKpi(id: MetricName, label: string, note: string): LaunchKpi {
    return {
      id,
      label,
      attribution: 'tracked',
      value: formatNumber(total(id)),
      ...standing(filters, compareWith && compareMetric(points, id, range, compareWith), {
        actual: total(id, quarterSoFar),
        value: targetFor(id),
        period,
        format: formatNumber,
      }),
      trend: trend(id),
      note,
    };
  }

  // The rate compares rate with rate, whatever the lengths of the periods.
  const previousVisits = compareWith ? total('sessions', compareWith) : 0;
  const previousRate = previousVisits > 0 ? total('key_events', compareWith) / previousVisits : 0;
  const visitTrend = trend('sessions');

  const kpis: LaunchKpi[] = [
    countKpi(
      'key_events',
      'Key events from DevRel links',
      byEvent[0] && keyEvents > 0
        ? `${labelFor(byEvent[0].key)} is the most common, at ${formatPercent(byEvent[0].share)}.`
        : 'No key events from DevRel links in this period.',
    ),
    countKpi('sessions', 'Visits from DevRel links', visits > 0 ? 'Visits that started from a link ending with the DevRel tag.' : 'No visits from DevRel links in this period.'),
    {
      id: 'key_event_rate',
      label: 'Key events per visit, DevRel links',
      attribution: 'tracked',
      value: rate === undefined ? '–' : formatPercent(rate),
      ...standing(filters, compareWith && rate !== undefined ? comparePeriods(rate, previousRate) : undefined),
      trend: trend('key_events').map((value, i) => (visitTrend[i] > 0 ? value / visitTrend[i] : 0)),
      note:
        rate === undefined
          ? 'No visits from DevRel links in this period.'
          : `${formatNumber(keyEvents)} key events from ${formatNumber(visits)} visits.`,
    },
  ];

  // Key events over time, stacked by event. An event keeps its color whatever the filters.
  const everyEvent = points.filter((p) => p.metric === 'key_events').map((p) => p.dimensions?.event ?? 'unknown');
  const series = seriesFor([], byEvent.map((row) => row.key), everyEvent);
  const bucketDays = chartBucketDays(range);
  const perEvent = series.map(({ key }) =>
    metricBuckets(points.filter((point: MetricPoint) => (point.dimensions?.event ?? 'unknown') === key), 'key_events', range, bucketDays),
  );
  const rows: ChartRow[] = (perEvent[0] ?? []).map((bucket, i) => ({
    ...rowLabels(bucket),
    values: Object.fromEntries(series.map(({ key }, k) => [key, perEvent[k][i].value])),
  }));
  const rowTotal = (row: ChartRow) => Object.values(row.values).reduce((sum, value) => sum + value, 0);
  const best = rows.reduce<ChartRow | undefined>((top, row) => (!top || rowTotal(row) > rowTotal(top) ? row : top), undefined);

  const activityTotal = byActivity.reduce((sum, row) => sum + row.value, 0);
  return {
    kpis,
    events: {
      series,
      rows,
      total: keyEvents,
      bucket: bucketName(bucketDays),
      caption:
        best && keyEvents > 0
          ? `The busiest ${bucketDays === 1 ? 'day' : 'stretch'} was ${best.period}, with ${formatNumber(rowTotal(best))} key events.`
          : 'No key events from DevRel links in this period.',
    },
    byActivity: {
      rows: byActivity.slice(0, 10),
      total: activityTotal,
      caption:
        byActivity[0] && activityTotal > 0
          ? `${byActivity[0].key} drove the most, at ${formatPercent(byActivity[0].share)} of key events from DevRel links.`
          : 'No key events from DevRel links in this period.',
    },
  };
}
