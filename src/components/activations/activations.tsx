import type { ReactNode } from 'react';
import { connection } from 'next/server';
import { BarList } from '@/components/charts/bar-list';
import { ChartCard, ChartEmpty, DataTable } from '@/components/charts/chart-card';
import { TimeChart } from '@/components/charts/time-chart';
import { Card, Eyebrow } from '@/components/ui';
import { cx } from '@/components/ui/cx';
import { getActivations, getVisits, type ActivationRow, type ActivationsResult } from '@/lib/activations';
import { linkTemplate, type ActivationsConfig } from '@/lib/activations/links';
import { ACTIVATIONS_FILE } from '@/lib/activations/local';
import { measureOf, signupRate, type Measure } from '@/lib/activations/measure';
import {
  RANGE_LABELS,
  breakdown,
  buckets,
  pairs,
  parseView,
  previousRange,
  resolveRange,
  rowsIn,
  seriesFor,
  total,
  type Share,
  type View,
} from '@/lib/activations/view';
import { today } from '@/lib/dates';
import { describeChange, formatDay, formatDayRange, formatNumber, formatPercent, type Delta } from '@/lib/format';
import { ViewControls } from './view-controls';

const MAX_PAIRS = 15;

interface ActivationsProps {
  config: ActivationsConfig;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The activations dashboard. Reads the URL and the data at request time, so it sits inside <Suspense>. */
export async function Activations({ config, searchParams }: ActivationsProps) {
  const params = await searchParams;
  await connection();
  const view = parseView(params);
  const measure = measureOf(config);
  const showVisits = Boolean(config.hubspot?.visits);
  const [result, visits] = await Promise.all([getActivations(config.exclude), showVisits ? getVisits(config.exclude) : null]);
  const lastDay = today();
  const signupRows = result.status === 'ok' ? result.rows : [];

  return (
    <>
      <ViewControls view={view} />
      {showVisits && <SectionTitle title={capitalize(measure.many)} />}
      {result.status === 'ok' ? (
        <ActivationsBody rows={result.rows} view={view} measure={measure} lastDay={lastDay} />
      ) : (
        <Card>
          <ChartEmpty>{emptyText(result, `${measure.many} through DevRel links`, `fetch them from ${measure.tool} into ${ACTIVATIONS_FILE}`)}</ChartEmpty>
        </Card>
      )}
      {visits && <VisitsSection visits={visits} signupRows={signupRows} view={view} measure={measure} lastDay={lastDay} />}
      <LinkStructure config={config} />
      {result.status === 'ok' && result.updated && (
        <p className="font-mono text-xs text-muted">Last collected {formatDay(result.updated.slice(0, 10))}.</p>
      )}
    </>
  );
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function SectionTitle({ title, caption }: { title: string; caption?: string }) {
  return (
    <div className="flex flex-col gap-1">
      <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
      {caption && <p className="max-w-3xl text-sm text-muted">{caption}</p>}
    </div>
  );
}

/** Why there is nothing to chart: never collected, collected with nothing yet, or no source in this data mode. */
function emptyText(result: Exclude<ActivationsResult, { status: 'ok' }>, what: string, howToCollect: string): string {
  if (result.status === 'none') {
    return `No ${what} yet.${result.updated ? ` Last checked ${formatDay(result.updated.slice(0, 10))}.` : ''}`;
  }
  if (result.status === 'empty') return `Nothing collected yet. Run "npm run collect" to ${howToCollect}.`;
  return `The "${result.mode}" data mode has no activations yet. Use DATA_MODE=local or DATA_MODE=sample.`;
}

function ActivationsBody({ rows, view, measure, lastDay }: { rows: ActivationRow[]; view: View; measure: Measure; lastDay: string }) {
  const range = resolveRange(view.range, lastDay, rows);
  const current = rowsIn(rows, range);
  const count = total(current);
  const change = view.range === 'all' ? undefined : describeChange(total(rowsIn(rows, previousRange(range))), count);

  const series = seriesFor(view.split, rows);
  const timeRows = buckets(rows, range, view.interval, view.split, series);
  const sources = breakdown(current, 'source');
  const mediums = breakdown(current, 'medium');
  const pairRows = pairs(current);
  const rangeText = formatDayRange(range.from, range.to);
  const per = view.interval === 'week' ? 'week' : 'day';

  return (
    <>
      <p className="hidden font-mono text-xs text-muted print:block">{rangeText}</p>

      <section aria-label={`${capitalize(measure.many)} totals`} className="grid gap-4 sm:grid-cols-3">
        <Stat label="Activations" value={formatNumber(count)}>
          <ChangeText change={change} view={view} rangeText={rangeText} />
        </Stat>
        <TopStat label="Top source" top={sources[0]} many={measure.many} />
        <TopStat label="Top medium" top={mediums[0]} many={measure.many} />
      </section>

      <ChartCard
        title={`Activations per ${per}`}
        caption={`${formatNumber(count)} ${measure.many} through DevRel links, ${rangeText}.`}
        legend={series}
        table={{
          columns: ['Period', ...series.map((s) => s.label)],
          rows: timeRows.map((row) => [row.period, ...series.map((s) => formatNumber(row.values[s.key] ?? 0))]),
        }}
      >
        {count > 0 ? (
          <TimeChart
            series={series}
            rows={timeRows}
            label={`Activations per ${per}, ${rangeText}${view.split === 'total' ? '' : `, split by ${view.split}`}.`}
          />
        ) : (
          <ChartEmpty />
        )}
      </ChartCard>

      <div className="grid gap-4 md:grid-cols-2">
        <BreakdownCard title="By source" caption="Where the link was posted (utm_source)." rows={sources} />
        <BreakdownCard title="By medium" caption="What kind of post it was (utm_medium)." rows={mediums} />
      </div>

      <ChartCard title="Source and medium" caption="Every source and medium pair, largest first.">
        {pairRows.length > 0 ? (
          <DataTable
            table={{
              columns: ['Source', 'Medium', 'Activations', 'Share'],
              textColumns: 2,
              rows: pairRows.slice(0, MAX_PAIRS).map((row) => [row.source, row.medium, formatNumber(row.value), formatPercent(row.share)]),
            }}
          />
        ) : (
          <ChartEmpty />
        )}
        {pairRows.length > MAX_PAIRS && (
          <p className="text-xs text-muted">The {MAX_PAIRS} largest of {pairRows.length} pairs.</p>
        )}
      </ChartCard>
    </>
  );
}

/** "+20% vs the 30 days before", or the range when there is nothing to compare. */
function ChangeText({ change, view, rangeText }: { change?: Delta; view: View; rangeText: string }) {
  if (!change) return <>{rangeText}</>;
  return (
    <>
      <span className={cx('font-semibold', TONE[change.tone])}>{change.text}</span> vs the {RANGE_LABELS[view.range].toLowerCase()} before
    </>
  );
}

interface VisitsSectionProps {
  visits: ActivationsResult;
  /** Sign-ups, for the share of visits that signed up. */
  signupRows: ActivationRow[];
  view: View;
  measure: Measure;
  lastDay: string;
}

/** DevRel visits from HubSpot traffic analytics, next to sign-ups, with the share of visits that signed up. */
function VisitsSection({ visits, signupRows, view, measure, lastDay }: VisitsSectionProps) {
  const title = (
    <SectionTitle
      title="Visits"
      caption={`Visits through DevRel links (utm_campaign), counted by ${measure.tool} traffic analytics. ${measure.tool} groups visits by its own channel and a label, not the links' exact utm_source and utm_medium.`}
    />
  );
  if (visits.status !== 'ok') {
    return (
      <>
        {title}
        <Card>
          <ChartEmpty>{emptyText(visits, 'visits through DevRel links', 'fetch them from HubSpot into data/visits.json')}</ChartEmpty>
        </Card>
      </>
    );
  }

  const rows = visits.rows;
  const range = resolveRange(view.range, lastDay, rows);
  const current = rowsIn(rows, range);
  const count = total(current);
  const change = view.range === 'all' ? undefined : describeChange(total(rowsIn(rows, previousRange(range))), count);
  const signups = total(rowsIn(signupRows, range));
  const rate = signupRate(signups, count);

  const series = seriesFor(view.split, rows);
  const timeRows = buckets(rows, range, view.interval, view.split, series);
  const labels = breakdown(current, 'source');
  const channels = breakdown(current, 'medium');
  const rangeText = formatDayRange(range.from, range.to);
  const per = view.interval === 'week' ? 'week' : 'day';
  const splitName = view.split === 'source' ? 'label' : 'channel';

  return (
    <>
      {title}
      <section aria-label="Visits totals" className="grid gap-4 sm:grid-cols-3">
        <Stat label="Visits" value={formatNumber(count)}>
          <ChangeText change={change} view={view} rangeText={rangeText} />
        </Stat>
        <Stat label={`Visits that ${measure.one === 'sign-up' ? 'signed up' : 'converted'}`} value={rate === null ? '—' : formatPercent(rate)}>
          {count > 0 ? `${formatNumber(signups)} ${measure.many} from ${formatNumber(count)} visits` : 'No visits in this range'}
        </Stat>
        <TopStat label="Top channel" top={channels[0]} many="visits" />
      </section>

      <ChartCard
        title={`Visits per ${per}`}
        caption={`${formatNumber(count)} visits through DevRel links, ${rangeText}.`}
        legend={series}
        table={{
          columns: ['Period', ...series.map((s) => s.label)],
          rows: timeRows.map((row) => [row.period, ...series.map((s) => formatNumber(row.values[s.key] ?? 0))]),
        }}
      >
        {count > 0 ? (
          <TimeChart
            series={series}
            rows={timeRows}
            label={`Visits per ${per}, ${rangeText}${view.split === 'total' ? '' : `, split by ${splitName}`}.`}
          />
        ) : (
          <ChartEmpty />
        )}
      </ChartCard>

      <div className="grid gap-4 md:grid-cols-2">
        <BreakdownCard title="Visits by channel" caption={`${measure.tool}'s channel for each visit, e.g. social or email.`} rows={channels} />
        <BreakdownCard title="Visits by label" caption={`${measure.tool}'s label for each visit, e.g. the site it came from.`} rows={labels} />
      </div>
    </>
  );
}

const TONE = { positive: 'text-positive', negative: 'text-negative', neutral: 'text-muted' } as const;

function Stat({ label, value, children }: { label: string; value: string; children?: ReactNode }) {
  return (
    <Card className="flex flex-col gap-2">
      <Eyebrow>{label}</Eyebrow>
      <p className="truncate text-4xl font-bold tracking-tight tabular-nums">{value}</p>
      <p className="text-sm text-muted">{children}</p>
    </Card>
  );
}

function TopStat({ label, top, many }: { label: string; top?: Share; many: string }) {
  return (
    <Stat label={label} value={top?.label ?? '—'}>
      {top ? `${formatNumber(top.value)} ${many}, ${formatPercent(top.share)} of the total` : `No ${many} in this range`}
    </Stat>
  );
}

function BreakdownCard({ title, caption, rows }: { title: string; caption: string; rows: Share[] }) {
  return (
    <ChartCard title={title} caption={caption}>
      {rows.length > 0 ? <BarList rows={rows} /> : <ChartEmpty />}
    </ChartCard>
  );
}

/** The link structure DevRel shares, so the dashboard documents what it counts. */
export function LinkStructure({ config }: { config: ActivationsConfig }) {
  return (
    <Card className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold">Link structure</h2>
        <p className="text-sm text-muted">
          Only links with utm_campaign={config.campaign} and {config.marker.key}={config.marker.value} count. Set utm_source
          and utm_medium for each post.
        </p>
      </div>
      <code className="block overflow-x-auto rounded-md bg-raised px-3 py-2 font-mono text-xs whitespace-nowrap">
        {linkTemplate(config)}
      </code>
    </Card>
  );
}

/** Holds the dashboard's place while it loads, so the page does not jump. */
export function ActivationsFallback() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-8">
      <div className="h-12 rounded-card border border-line bg-surface" />
      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-32 rounded-card border border-line bg-surface" />
        ))}
      </div>
      <div className="h-96 rounded-card border border-line bg-surface" />
    </div>
  );
}
