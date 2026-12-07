import type { Metadata } from 'next';
import { Suspense } from 'react';
import { BarList } from '@/components/charts/bar-list';
import { ChartCard, ChartEmpty } from '@/components/charts/chart-card';
import { TimeChart } from '@/components/charts/time-chart';
import { FilterBar, FilterBarFallback } from '@/components/filters/filter-bar';
import { Card, Eyebrow, Headline, KpiTile } from '@/components/ui';
import config from '@/lib/config';
import { getLaunch } from '@/lib/dashboards/launch';
import { getDataStore } from '@/lib/data';
import { getFilters } from '@/lib/filters/server';
import { formatNumber, formatPercent } from '@/lib/format';
import { PACKAGE_MANAGERS } from '@/lib/installs';

export const metadata: Metadata = { title: config.pages.launch };

export default function LaunchPage({ searchParams }: PageProps<'/launch'>) {
  return (
    <main className="flex flex-1 flex-col gap-8">
      <div className="flex flex-col gap-4">
        <Eyebrow>{config.pages.launch}</Eyebrow>
        <Headline lead="Install clicks" accent="from DevRel." />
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
  const launch = await getLaunch(getDataStore(), filters, context);
  const { kpis, clicks, byPackageManager, byActivity, connected } = launch;

  return (
    <>
      <FilterBar filters={filters} context={context} />

      {!connected && <SetupCard />}

      <section aria-label="Headline numbers" className="grid gap-4 sm:grid-cols-3">
        {kpis.map(({ id, ...kpi }) => (
          <KpiTile key={id} {...kpi} />
        ))}
      </section>

      <ChartCard
        title={`Install clicks from DevRel links per ${clicks.bucket}, by package manager`}
        caption={clicks.caption}
        legend={clicks.series}
        table={{
          columns: ['Period', ...clicks.series.map((s) => s.label), 'Total'],
          rows: clicks.rows.map((row) => {
            const values = clicks.series.map((s) => row.values[s.key] ?? 0);
            return [row.period, ...values.map(formatNumber), formatNumber(values.reduce((a, b) => a + b, 0))];
          }),
        }}
      >
        {clicks.total > 0 ? (
          <TimeChart kind="columns" series={clicks.series} rows={clicks.rows} label="Install clicks over time, stacked by package manager" />
        ) : (
          <ChartEmpty />
        )}
      </ChartCard>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <ChartCard
          title="By package manager"
          caption={byPackageManager.caption}
          table={{
            columns: ['Package manager', 'Install clicks', 'Share'],
            rows: byPackageManager.rows.map((row) => [row.label, formatNumber(row.value), formatPercent(row.share)]),
          }}
        >
          {clicks.total > 0 ? (
            <BarList rows={byPackageManager.rows.map((row) => ({ label: row.label, value: row.value, share: row.share }))} />
          ) : (
            <ChartEmpty />
          )}
        </ChartCard>

        <ChartCard
          title="By activity"
          caption={byActivity.caption}
          table={{
            columns: ['Activity', 'Install clicks', 'Share'],
            rows: byActivity.rows.map((row) => [row.key, formatNumber(row.value), formatPercent(row.share)]),
          }}
        >
          {clicks.total > 0 ? (
            <BarList rows={byActivity.rows.map((row) => ({ label: row.key, value: row.value, share: row.share }))} colorIndex={1} />
          ) : (
            <ChartEmpty />
          )}
        </ChartCard>
      </div>

      <HowWeCount />
    </>
  );
}

function SetupCard() {
  return (
    <Card as="section" aria-labelledby="setup-heading" className="flex flex-col gap-3">
      <h2 id="setup-heading" className="text-lg font-semibold">
        Connect Google Analytics to fill this page
      </h2>
      <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-sm text-muted">
        <li>In Google Analytics, open Admin, then Data streams, and check that Enhanced measurement has Outbound clicks and File downloads turned on.</li>
        <li>Give the dashboard read access: set GA4_PROPERTY_ID and GOOGLE_APPLICATION_CREDENTIALS in .env. The Data sources page lists the steps.</li>
        <li>
          Make every link with <code className="font-mono">npm run utm</code>, so it ends with {config.attribution.tag}, and point it at
          the install page.
        </li>
        <li>Run <code className="font-mono">npm run collect</code>.</li>
      </ol>
    </Card>
  );
}

function HowWeCount() {
  const registries = PACKAGE_MANAGERS.filter((pm) => pm.domains.length > 0).map((pm) => pm.label);
  return (
    <Card as="section" aria-labelledby="how-heading" className="flex flex-col gap-3">
      <h2 id="how-heading" className="text-lg font-semibold">
        How install clicks are counted
      </h2>
      <div className="flex max-w-3xl flex-col gap-2 text-sm text-muted">
        <p>
          Installs themselves can’t be counted: package managers never say who installed or why. Install clicks are the
          closest number that can be tied to DevRel. Each one is a visitor who arrived through a DevRel link ending with{' '}
          {config.attribution.tag} and then, in the same visit:
        </p>
        <ul className="flex list-disc flex-col gap-1 pl-5">
          <li>clicked through to {registries.join(', ')},</li>
          <li>downloaded an installer or archive from the site, or</li>
          <li>triggered an install event the site already sends{config.ga4.installEvents.length > 0 ? ` (${config.ga4.installEvents.join(', ')})` : ''}.</li>
        </ul>
        <p>
          Copying an install command from the page is only counted when the site sends an event for it. Visits from
          other teams’ links, search or ads are never counted.
        </p>
      </div>
    </Card>
  );
}
