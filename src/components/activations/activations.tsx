import type { ReactNode } from 'react';
import { connection } from 'next/server';
import { BarList } from '@/components/charts/bar-list';
import { ChartCard, ChartEmpty, DataTable } from '@/components/charts/chart-card';
import { TimeChart } from '@/components/charts/time-chart';
import { Card, Eyebrow } from '@/components/ui';
import { cx } from '@/components/ui/cx';
import { getActivations } from '@/lib/activations';
import { linkTemplate, type ActivationsConfig } from '@/lib/activations/links';
import { ACTIVATIONS_FILE } from '@/lib/activations/local';
import { measureOf } from '@/lib/activations/measure';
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
} from '@/lib/activations/view';
import { today } from '@/lib/dates';
import { describeChange, formatDay, formatDayRange, formatNumber, formatPercent } from '@/lib/format';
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
  const result = await getActivations();

  if (result.status !== 'ok') {
    return (
      <>
        <ViewControls view={view} />
        <Card>
          <ChartEmpty>
            {result.status === 'none'
              ? `No ${measure.many} through DevRel links yet.${result.updated ? ` Last checked ${formatDay(result.updated.slice(0, 10))}.` : ''}`
              : result.status === 'empty'
                ? `No activations collected yet. Run "npm run collect" to fetch them from ${measure.tool} into ${ACTIVATIONS_FILE}.`
                : `The "${result.mode}" data mode has no activations yet. Use DATA_MODE=local or DATA_MODE=sample.`}
          </ChartEmpty>
        </Card>
        <LinkStructure config={config} />
      </>
    );
  }

  const { rows, updated } = result;
  const lastDay = today();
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
      <ViewControls view={view} />
      <p className="hidden font-mono text-xs text-muted print:block">{rangeText}</p>

      <section aria-label="Totals" className="grid gap-4 sm:grid-cols-3">
        <Stat label="Activations" value={formatNumber(count)}>
          {change ? (
            <>
              <span className={cx('font-semibold', TONE[change.tone])}>{change.text}</span> vs the {RANGE_LABELS[view.range].toLowerCase()} before
            </>
          ) : (
            rangeText
          )}
        </Stat>
        <TopStat label="Top source" top={sources[0]} />
        <TopStat label="Top medium" top={mediums[0]} />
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

      <LinkStructure config={config} />
      {updated && <p className="font-mono text-xs text-muted">Last collected {formatDay(updated.slice(0, 10))}.</p>}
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

function TopStat({ label, top }: { label: string; top?: Share }) {
  return (
    <Stat label={label} value={top?.label ?? '—'}>
      {top ? `${formatNumber(top.value)} activations, ${formatPercent(top.share)} of the total` : 'No activations in this range'}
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
