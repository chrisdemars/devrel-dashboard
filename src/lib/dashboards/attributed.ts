// The "DevRel attributed activities" chart: visits that started from a link
// ending with the DevRel tag (team=dr by default), per activity, over time.
// Each activity is a utm_campaign, or the page the link pointed to when it had
// no campaign. Everything here comes from GA4 points the collector already
// limited to tagged visits, so nothing another team drove is counted.

import type { DateRange, MetricPoint } from '../data/types';
import { formatNumber, formatPercent } from '../format';
import { metricBuckets } from '../metrics';
import { CHART_COLORS } from '../../theme/tokens';
import { bucketName, chartBucketDays, rowLabels, type ChartRow, type ChartSeries } from './shared';

/** Activities shown on their own; the rest are added up as "Other activities". */
const SHOWN = 6;
const OTHER = '__other';

export interface ActivityResult {
  activity: string;
  visits: number;
  engaged: number;
  keyEvents: number;
  /** The channel (utm_source) that brought the most visits. */
  topChannel?: string;
}

export interface AttributedActivities {
  series: ChartSeries[];
  rows: ChartRow[];
  /** "day", "week" or "30 days". */
  bucket: string;
  /** Every activity with visits in the range, most visits first. */
  results: ActivityResult[];
  total: number;
  caption: string;
  /** Said instead of a chart when there is nothing to draw. */
  empty: string;
}

const activityOf = (point: MetricPoint) => point.dimensions?.campaign;
const inRange = (point: MetricPoint, range: DateRange) => point.date >= range.from && point.date <= range.to;

export function attributedActivities(
  points: MetricPoint[],
  range: DateRange,
  { tag, connected }: { tag: string; connected: boolean },
): AttributedActivities {
  const tagged = points.filter((point) => activityOf(point) !== undefined);
  const visits = tagged.filter((point) => point.metric === 'sessions');

  // Totals per activity in the range.
  const results = new Map<string, ActivityResult & { channels: Map<string, number> }>();
  const resultFor = (activity: string) => {
    let result = results.get(activity);
    if (!result) results.set(activity, (result = { activity, visits: 0, engaged: 0, keyEvents: 0, channels: new Map() }));
    return result;
  };
  for (const point of tagged) {
    if (!inRange(point, range)) continue;
    const result = resultFor(activityOf(point)!);
    if (point.metric === 'sessions') {
      result.visits += point.value;
      const channel = point.dimensions?.channel ?? 'unknown';
      result.channels.set(channel, (result.channels.get(channel) ?? 0) + point.value);
    } else if (point.metric === 'engaged_sessions') result.engaged += point.value;
    else if (point.metric === 'key_events') result.keyEvents += point.value;
  }
  const ranked = [...results.values()]
    .filter((result) => result.visits > 0 || result.keyEvents > 0)
    .sort((a, b) => b.visits - a.visits || a.activity.localeCompare(b.activity))
    .map(({ channels, ...result }) => {
      const [topChannel] = [...channels].sort((a, b) => b[1] - a[1])[0] ?? [];
      return { ...result, ...(topChannel && { topChannel }) };
    });
  const total = ranked.reduce((sum, result) => sum + result.visits, 0);

  // An activity keeps its color whatever the filters: colors go by when it was
  // first seen in all the data, not by its rank in the range.
  const firstSeen = [...new Set([...visits].sort((a, b) => a.date.localeCompare(b.date)).map((point) => activityOf(point)!))];
  const shown = ranked.filter((result) => result.visits > 0).slice(0, SHOWN).map((result) => result.activity);
  const hasOther = ranked.some((result) => result.visits > 0 && !shown.includes(result.activity));
  const keys = [...firstSeen.filter((activity) => shown.includes(activity)), ...(hasOther ? [OTHER] : [])];
  const series: ChartSeries[] = keys.map((key) => ({
    key,
    label: key === OTHER ? 'Other activities' : key,
    colorIndex: key === OTHER ? CHART_COLORS - 1 : firstSeen.indexOf(key) % (CHART_COLORS - 1),
  }));

  const bucketDays = chartBucketDays(range);
  const perKey = keys.map((key) =>
    metricBuckets(
      visits.filter((point) => (key === OTHER ? !shown.includes(activityOf(point)!) : activityOf(point) === key)),
      'sessions',
      range,
      bucketDays,
    ),
  );
  const rows: ChartRow[] = (perKey[0] ?? []).map((bucket, i) => ({
    ...rowLabels(bucket),
    values: Object.fromEntries(keys.map((key, k) => [key, perKey[k][i].value])),
  }));

  const [top] = ranked;
  const caption =
    total > 0
      ? `${formatNumber(total)} visits from links ending with ${tag}, across ${formatNumber(ranked.length)} ${ranked.length === 1 ? 'activity' : 'activities'}. ${top.activity} brought the most (${formatPercent(top.visits / total)}).`
      : `Visits that started from a link ending with ${tag}, by activity.`;
  const empty = connected
    ? `No visits from links ending with ${tag} in this period. Share links made with npm run utm.`
    : `Google Analytics isn't connected yet, so visits from links ending with ${tag} can't be counted. See Data sources.`;

  return { series, rows, bucket: bucketName(bucketDays), results: ranked, total, caption, empty };
}
