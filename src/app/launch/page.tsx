import type { Metadata } from 'next';
import { Suspense } from 'react';
import { BarList } from '@/components/charts/bar-list';
import { ChartCard, ChartEmpty } from '@/components/charts/chart-card';
import { TimeChart } from '@/components/charts/time-chart';
import { FilterBar, FilterBarFallback } from '@/components/filters/filter-bar';
import { Eyebrow, Headline, KpiTile } from '@/components/ui';
import config from '@/lib/config';
import { getLaunch } from '@/lib/dashboards/launch';
import { getDataStore } from '@/lib/data';
import { getFilters } from '@/lib/filters/server';
import { formatNumber, formatPercent } from '@/lib/format';

export const metadata: Metadata = { title: config.pages.launch };

export default function LaunchPage({ searchParams }: PageProps<'/launch'>) {
  return (
    <main className="flex flex-1 flex-col gap-8">
      <div className="flex flex-col gap-4">
        <Eyebrow>{config.pages.launch}</Eyebrow>
        <Headline lead="Launch interest" accent="from DevRel." />
      </div>
      {/* The filters come from the URL, which is only known at request time. */}
      <Suspense fallback={<FilterBarFallback />}>
        <Dashboard searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Dashboard({ searchParams }: Pick<PageProps<'/launch'>, 'searchParams'>) {
  const { filters, context } = await getFilters(searchParams);
  const { kpis, events, byActivity } = await getLaunch(getDataStore(), filters, context);
  const tag = config.attribution.tag;

  return (
    <>
      <div className="flex flex-col gap-2">
        <FilterBar filters={filters} context={context} />
        <p className="text-sm text-muted">
          Everything here comes from visits that started from a link ending with {tag}. Key events are the actions you
          mark in Google Analytics, such as clicks to install. Installs themselves can’t be counted: package managers
          never say who installed or why.
        </p>
      </div>

      <section aria-label="Headline numbers" className="grid gap-4 sm:grid-cols-3">
        {kpis.map(({ id, ...kpi }) => (
          <KpiTile key={id} {...kpi} />
        ))}
      </section>

      <ChartCard
        title={`Key events from DevRel links per ${events.bucket}, by event`}
        caption={events.caption}
        legend={events.series}
        table={{
          columns: ['Period', ...events.series.map((s) => s.label), 'Total'],
          rows: events.rows.map((row) => {
            const values = events.series.map((s) => row.values[s.key] ?? 0);
            return [row.period, ...values.map(formatNumber), formatNumber(values.reduce((a, b) => a + b, 0))];
          }),
        }}
      >
        {events.total > 0 ? (
          <TimeChart kind="columns" series={events.series} rows={events.rows} label="Key events over time, stacked by event" />
        ) : (
          <ChartEmpty />
        )}
      </ChartCard>

      <ChartCard
        title="Key events by activity"
        caption={byActivity.caption}
        table={{
          columns: ['Activity', 'Key events', 'Share'],
          rows: byActivity.rows.map((row) => [row.key, formatNumber(row.value), formatPercent(row.share)]),
        }}
      >
        {byActivity.total > 0 ? (
          <BarList rows={byActivity.rows.map((row) => ({ label: row.key, value: row.value, share: row.share }))} />
        ) : (
          <ChartEmpty />
        )}
      </ChartCard>
    </>
  );
}
