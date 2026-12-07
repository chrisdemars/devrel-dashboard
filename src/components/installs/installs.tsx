import type { ReactNode } from 'react';
import { connection } from 'next/server';
import { BarList } from '@/components/charts/bar-list';
import { ChartCard, ChartEmpty, DataTable } from '@/components/charts/chart-card';
import { ChoiceNav, ControlBar } from '@/components/charts/choice-nav';
import { TimeChart } from '@/components/charts/time-chart';
import { Card, Eyebrow } from '@/components/ui';
import { cx } from '@/components/ui/cx';
import { INTERVALS, INTERVAL_LABELS, RANGES, RANGE_LABELS } from '@/lib/activations/view';
import { today } from '@/lib/dates';
import { describeChange, formatDay, formatDayRange, formatNumber, formatPercent } from '@/lib/format';
import { getInstalls, type InstallsConfig } from '@/lib/installs';
import { INSTALLS_FILE } from '@/lib/installs/local';
import {
  installBuckets,
  installsRange,
  isPrelaunch,
  installsViewHref,
  parseInstallsView,
  platformSeries,
  platformTotals,
  previousTotal,
  sourceLabel,
  sourcePackages,
  totalInstalls,
  BASELINE_DAYS,
  type InstallsView,
  type PlatformTotal,
} from '@/lib/installs/view';

/** Shown on every chart: these numbers are not DevRel's. */
export const NOT_ATTRIBUTED = 'All installs, not attributed to DevRel';
const NO_DATA = 'No data available';

interface InstallsProps {
  config: InstallsConfig;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function Controls({ view }: { view: InstallsView }) {
  return (
    <ControlBar>
      <ChoiceNav legend="Range" options={RANGES} labels={RANGE_LABELS} selected={view.range} href={(range) => installsViewHref(view, { range })} />
      <ChoiceNav
        legend="Interval"
        options={INTERVALS}
        labels={INTERVAL_LABELS}
        selected={view.interval}
        href={(interval) => installsViewHref(view, { interval })}
      />
    </ControlBar>
  );
}

/** The installs dashboard. Reads the URL and the data at request time, so it sits inside <Suspense>. */
export async function Installs({ config, searchParams }: InstallsProps) {
  const params = await searchParams;
  await connection();
  const view = parseInstallsView(params);
  const result = await getInstalls(config);

  if (result.status !== 'ok') {
    return (
      <>
        <Controls view={view} />
        <Card>
          <ChartEmpty>
            {result.status === 'empty'
              ? `No installs collected yet. Run npm run collect:installs to fill ${INSTALLS_FILE}.`
              : `The "${result.mode}" data mode has no installs yet. Use DATA_MODE=local or DATA_MODE=sample.`}
          </ChartEmpty>
        </Card>
        <PlatformsTable totals={platformTotals(platformSeries(config, { daily: [], snapshots: [] }), { from: today(), to: today() })} config={config} />
      </>
    );
  }

  const { data } = result;
  const series = platformSeries(config, data);

  if (isPrelaunch(config, today())) {
    const empty = platformTotals(series, { from: today(), to: today() });
    return (
      <>
        <Card className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">Not released yet</h2>
          <p className="text-sm text-muted">
            Counting starts at launch: <span className="text-ink">{formatDay(config.launch!)}, 00:00 UTC</span>. Downloads before then
            come from testing, CI, mirrors and scanners, not users, so they are left out. They set each platform&apos;s pre-launch
            baseline below: the background level to read the launch numbers against.
          </p>
        </Card>
        <PlatformsTable totals={empty} config={config} />
        {data.updated && <p className="font-mono text-xs text-muted">Last collected {formatDay(data.updated.slice(0, 10))}.</p>}
      </>
    );
  }

  const range = installsRange(view.range, today(), series, config.launch);
  const totals = platformTotals(series, range);
  const count = totalInstalls(totals);
  const previous = view.range === 'all' ? undefined : previousTotal(series, range);
  const change = previous === undefined ? undefined : describeChange(previous, count);

  const withData = totals.filter((t) => t.value !== null);
  const withoutData = totals.filter((t) => t.value === null);
  const ranked = [...withData].sort((a, b) => b.value! - a.value!);
  const partial = withData.filter((t) => t.partial);

  const chartSeries = withData.map((t) => ({ key: t.series.platform.id, label: t.series.platform.label, colorIndex: t.series.colorIndex }));
  const timeRows = installBuckets(series, range, view.interval);
  const rangeText = formatDayRange(range.from, range.to);
  const per = view.interval === 'week' ? 'week' : 'day';
  const startsLate = partial.map((t) => `${t.series.platform.label} from ${formatDay(t.series.since!)}`).join(', ');

  return (
    <>
      <Controls view={view} />
      <p className="hidden font-mono text-xs text-muted print:block">{rangeText}</p>

      <section aria-label="Totals" className="grid gap-4 sm:grid-cols-3">
        <Stat label="Installs" value={withData.length > 0 ? formatNumber(count) : '—'}>
          {change ? (
            <>
              <span className={cx('font-semibold', TONE[change.tone])}>{change.text}</span> vs the {RANGE_LABELS[view.range].toLowerCase()} before
            </>
          ) : (
            `${rangeText}, ${withData.length} of ${totals.length} platforms`
          )}
        </Stat>
        <Stat label="Top platform" value={ranked[0]?.series.platform.label ?? '—'}>
          {ranked[0] ? `${formatNumber(ranked[0].value!)} installs, ${formatPercent(ranked[0].share!)} of the total` : 'No platform has numbers for this range'}
        </Stat>
        <Stat label="No public data" value={`${withoutData.length} of ${totals.length}`}>
          {withoutData.length > 0 ? withoutData.map((t) => t.series.platform.label).join(', ') : 'Every platform has numbers'}
        </Stat>
      </section>

      <ChartCard
        title={`Installs per ${per}, by platform`}
        caption={`${NOT_ATTRIBUTED}. ${formatNumber(count)} downloads and pulls across the platforms with public numbers, ${rangeText}.${startsLate ? ` Counted ${startsLate}.` : ''}`}
        legend={chartSeries}
        table={{
          columns: ['Period', ...chartSeries.map((s) => s.label)],
          rows: timeRows.map((row) => [row.period, ...chartSeries.map((s) => (s.key in row.values ? formatNumber(row.values[s.key]) : '—'))]),
        }}
      >
        {count > 0 ? (
          <TimeChart series={chartSeries} rows={timeRows} label={`Installs per ${per} by platform, ${rangeText}. ${NOT_ATTRIBUTED}.`} />
        ) : (
          <ChartEmpty />
        )}
      </ChartCard>

      <div className="grid gap-4 md:grid-cols-2">
        <ChartCard
          title="Share of installs"
          caption={`${NOT_ATTRIBUTED}. Each platform's part of the ${formatNumber(count)} installs with public numbers.`}
        >
          {ranked.length > 0 ? (
            <BarList rows={ranked.map((t) => ({ label: t.series.platform.label, value: t.value!, share: t.share! }))} />
          ) : (
            <ChartEmpty />
          )}
        </ChartCard>
        <ChartCard title="No data available" caption="Platforms in the setup guide without numbers. They are left out of the totals, not counted as 0.">
          {withoutData.length > 0 ? (
            <ul className="flex flex-col gap-3 text-sm">
              {withoutData.map((t) => (
                <li key={t.series.platform.id} className="flex flex-col gap-0.5">
                  <span className="flex items-baseline justify-between gap-3">
                    <span>{t.series.platform.label}</span>
                    <span className="text-muted">{NO_DATA}</span>
                  </span>
                  <span className="text-xs text-muted">{t.series.note ?? `No numbers for ${rangeText}`}</span>
                </li>
              ))}
            </ul>
          ) : (
            <ChartEmpty>Every platform has numbers for this range.</ChartEmpty>
          )}
        </ChartCard>
      </div>

      <PlatformsTable totals={totals} config={config} />
      {data.updated && <p className="font-mono text-xs text-muted">Last collected {formatDay(data.updated.slice(0, 10))}.</p>}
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

/** Every install method in the guide: its command, where its numbers come from and what it counted. */
function PlatformsTable({ totals, config }: { totals: PlatformTotal[]; config: InstallsConfig }) {
  const { guide, launch } = config;
  const prelaunch = isPrelaunch(config, today());
  const installs = (t: PlatformTotal) =>
    t.value !== null ? formatNumber(t.value) : prelaunch && t.series.status !== 'none' ? `From ${formatDay(launch!)}` : NO_DATA;
  const baseline = (t: PlatformTotal) => (t.series.baseline === undefined ? '—' : `${formatNumber(Math.round(t.series.baseline))} a day`);
  return (
    <ChartCard
      title="Install methods"
      caption={`Every install method in the setup guide and where its numbers come from. ${NOT_ATTRIBUTED}.`}
    >
      <DataTable
        table={{
          columns: ['Platform', 'Install command', 'Counted from', 'Packages', 'Installs', 'Share', ...(launch ? ['Pre-launch baseline'] : [])],
          textColumns: 4,
          rows: totals.map((t) => [
            t.series.platform.label,
            t.series.platform.command ?? '—',
            sourceLabel(t.series.platform),
            sourcePackages(t.series.platform).join(', ') || '—',
            installs(t),
            t.share === null ? '—' : formatPercent(t.share),
            ...(launch ? [baseline(t)] : []),
          ]),
        }}
      />
      <p className="text-xs text-muted">
        Downloads and pulls as each platform counts them: they include CI runs, reinstalls and automated downloads, so they
        are not unique users.
        {launch && (
          <>
            {' '}
            Counted from launch, {formatDay(launch)} at 00:00 UTC. The pre-launch baseline is the average a day over the{' '}
            {BASELINE_DAYS} days before launch, when no user could have installed: the background of testing, CI, mirrors and
            scanners.
          </>
        )}
        {guide && (
          <>
            {' '}
            Install methods from{' '}
            <a href={guide} className="text-ink underline underline-offset-2 hover:text-accent">
              the setup guide
            </a>
            .
          </>
        )}
      </p>
    </ChartCard>
  );
}

/** The notice at the top of the page. */
export function NotAttributedNotice() {
  return (
    <p className="w-fit rounded-full border border-warning px-3 py-1 font-mono text-xs tracking-[0.14em] text-warning uppercase">
      {NOT_ATTRIBUTED}
    </p>
  );
}

/** Holds the dashboard's place while it loads, so the page does not jump. */
export function InstallsFallback() {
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
