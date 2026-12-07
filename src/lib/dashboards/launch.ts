// The numbers on the CLI install page. Installs can't be counted: package
// managers never say who installed or why. What can be counted is install
// clicks (see src/lib/installs.ts) from visits that started from a DevRel link,
// one ending with the DevRel tag.

import type { Attribution } from '../attribution';
import { quarterOf } from '../data/dates';
import type { DataStore, DateRange, MetricName } from '../data/types';
import { comparisonRange, type FilterContext, type Filters } from '../filters';
import { formatNumber, formatPercent } from '../format';
import { PACKAGE_MANAGERS, packageManagerLabel } from '../installs';
import { comparePeriods, compareMetric, metricBreakdown, metricBuckets, metricTotal, periodRange, trendBucketDays, type BreakdownRow } from '../metrics';
import { bucketName, chartBucketDays, rowLabels, type ChartRow, type ChartSeries } from './shared';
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

export interface LabelledRow extends BreakdownRow {
  label: string;
  colorIndex: number;
}

export interface Launch {
  kpis: LaunchKpi[];
  /** Install clicks per period, stacked by package manager. */
  clicks: { series: ChartSeries[]; rows: ChartRow[]; total: number; caption: string; bucket: string };
  byPackageManager: { rows: LabelledRow[]; caption: string };
  byActivity: { rows: BreakdownRow[]; caption: string };
  /** True once the analytics source is connected. */
  connected: boolean;
}

const ORDER = PACKAGE_MANAGERS.map((pm) => pm.id);
const colorOf = (id: string) => (ORDER.includes(id) ? ORDER.indexOf(id) : ORDER.length);

export async function getLaunch(store: DataStore, filters: Filters, context: FilterContext): Promise<Launch> {
  const range: DateRange = { from: filters.from, to: filters.to };
  const compareWith = comparisonRange(filters, context);
  const period = quarterOf(filters.to);
  const [points, targets, statuses] = await Promise.all([store.getMetricPoints(), store.getTargets(), store.getSourceStatuses()]);

  const total = (metric: MetricName, within: Partial<DateRange> = range) => metricTotal(points, metric, within);
  const trend = (metric: MetricName) => metricBuckets(points, metric, range, trendBucketDays(range)).map((bucket) => bucket.value);
  const targetFor = (metric: MetricName) => targets.find((target) => target.metric === metric && target.period === period)?.value;
  const quarterSoFar = { from: periodRange(period)!.from, to: filters.to };

  const clicks = total('install_clicks');
  const visits = total('sessions');
  const rate = visits > 0 ? clicks / visits : undefined;
  const byManager = metricBreakdown(points, 'install_clicks', 'package_manager', range);
  const byActivity = metricBreakdown(points, 'install_clicks', 'campaign', range);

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
  const previousRate = previousVisits > 0 ? total('install_clicks', compareWith) / previousVisits : 0;
  const visitTrend = trend('sessions');

  const kpis: LaunchKpi[] = [
    countKpi(
      'install_clicks',
      'Install clicks from DevRel links',
      byManager[0] && clicks > 0
        ? `${packageManagerLabel(byManager[0].key)} gets the most, at ${formatPercent(byManager[0].share)}.`
        : 'No install clicks from DevRel links in this period.',
    ),
    countKpi('sessions', 'Visits from DevRel links', visits > 0 ? 'Visits that started from a link ending with the DevRel tag.' : 'No visits from DevRel links in this period.'),
    {
      id: 'install_click_rate',
      label: 'Visits that clicked to install',
      attribution: 'tracked',
      value: rate === undefined ? '–' : formatPercent(rate),
      ...standing(filters, compareWith && rate !== undefined ? comparePeriods(rate, previousRate) : undefined),
      trend: trend('install_clicks').map((value, i) => (visitTrend[i] > 0 ? value / visitTrend[i] : 0)),
      note:
        rate === undefined
          ? 'No visits from DevRel links in this period.'
          : `${formatNumber(clicks)} install clicks from ${formatNumber(visits)} visits.`,
    },
  ];

  // Install clicks over time, stacked by package manager. Each keeps its color whatever the filters.
  const keys = [...byManager.map((row) => row.key)].sort((a, b) => colorOf(a) - colorOf(b) || a.localeCompare(b));
  const series: ChartSeries[] = keys.map((key) => ({ key, label: packageManagerLabel(key), colorIndex: colorOf(key) }));
  const bucketDays = chartBucketDays(range);
  const perManager = keys.map((key) =>
    metricBuckets(points.filter((point) => point.dimensions?.package_manager === key), 'install_clicks', range, bucketDays),
  );
  const rows: ChartRow[] = (perManager[0] ?? []).map((bucket, i) => ({
    ...rowLabels(bucket),
    values: Object.fromEntries(keys.map((key, k) => [key, perManager[k][i].value])),
  }));
  const rowTotal = (row: ChartRow) => Object.values(row.values).reduce((sum, value) => sum + value, 0);
  const best = rows.reduce<ChartRow | undefined>((top, row) => (!top || rowTotal(row) > rowTotal(top) ? row : top), undefined);

  const none = 'No install clicks from DevRel links in this period.';
  return {
    kpis,
    clicks: {
      series,
      rows,
      total: clicks,
      bucket: bucketName(bucketDays),
      caption:
        best && clicks > 0
          ? `The busiest ${bucketDays === 1 ? 'day' : 'stretch'} was ${best.period}, with ${formatNumber(rowTotal(best))} install clicks.`
          : none,
    },
    byPackageManager: {
      rows: byManager.map((row) => ({ ...row, label: packageManagerLabel(row.key), colorIndex: colorOf(row.key) })),
      caption: byManager[0] && clicks > 0 ? `Where people from DevRel links went to install.` : none,
    },
    byActivity: {
      rows: byActivity.slice(0, 10),
      caption:
        byActivity[0] && clicks > 0
          ? `${byActivity[0].key} drove the most, at ${formatPercent(byActivity[0].share)} of install clicks.`
          : none,
    },
    connected: statuses.find((source) => source.id === 'ga4')?.status === 'ok',
  };
}
