import type { ReactNode } from 'react';
import { BarList } from '@/components/charts/bar-list';
import { DataTable } from '@/components/charts/chart-card';
import { formatDay, formatNumber, formatPercent } from '@/lib/format';
import { NOT_ATTRIBUTED, PERIOD_DAYS, type ReportData } from '@/lib/report';
import { ActivationsChart, ChangeLine, Figure, Missing, NotAttributed, PeriodLine, SourceBars } from './parts';

const MAX_PAIRS = 10;

function Section({ title, children, newPage }: { title: string; children: ReactNode; newPage?: boolean }) {
  return (
    <section className={newPage ? 'flex flex-col gap-4 print:break-before-page' : 'flex flex-col gap-4'}>
      <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
      {children}
    </section>
  );
}

/**
 * The report as one document: an executive summary on the first page, then
 * the details. Printing it (or `npm run report`) gives the PDF.
 */
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function ReportDocument({ report, prepared }: { report: ReportData & { sample: boolean }; prepared: string }) {
  const { activations, installs, period, measure } = report;
  const launch = period.number === 1;
  const baselines = installs.status === 'ok' && installs.platforms.some((p) => p.baseline !== undefined);

  return (
    <article className="mx-auto flex w-full max-w-3xl flex-col gap-10">
      {/* Page 1: executive summary */}
      <header className="flex flex-col gap-2">
        <p className="font-mono text-xs tracking-[0.18em] text-muted uppercase">{report.org} · DevRel impact report</p>
        <h1 className="text-4xl font-bold tracking-tight">DevRel Attribution Activations</h1>
        <p className="text-lg text-muted">
          <PeriodLine report={report} />
        </p>
        <p className="text-xs text-muted">Prepared {formatDay(prepared)}. All days are UTC.</p>
        {report.sample && (
          <p className="w-fit rounded-full border border-warning px-3 py-1 font-mono text-[0.65rem] tracking-[0.14em] text-warning uppercase">
            Sample data: these numbers are not real
          </p>
        )}
      </header>

      {activations.status === 'ok' ? (
        <section aria-label="Headline" className="grid gap-3 sm:grid-cols-3 print:grid-cols-3">
          <Figure label="Activations" value={formatNumber(activations.total)}>
            <ChangeLine activations={activations} launch={launch} many={measure.many} />
          </Figure>
          <Figure label="Top source" value={activations.sources[0]?.label ?? '—'}>
            {activations.sources[0]
              ? `${formatNumber(activations.sources[0].value)} ${measure.many}, ${formatPercent(activations.sources[0].share)} of the total`
              : `No ${measure.many} in this period`}
          </Figure>
          {activations.launchWeek ? (
            <Figure label="Launch week" value={formatNumber(activations.launchWeek.total)}>
              {formatPercent(activations.launchWeek.share)} of the period, in its first {activations.launchWeek.days} days
            </Figure>
          ) : activations.launchPeriod !== undefined ? (
            <Figure label="Launch period" value={formatNumber(activations.launchPeriod)}>
              This period is {activations.launchPeriod > 0 ? formatPercent(activations.total / activations.launchPeriod) : '—'} of the launch
              period
            </Figure>
          ) : (
            <Figure label="Top medium" value={activations.mediums[0]?.label ?? '—'}>
              {activations.mediums[0] ? `${formatPercent(activations.mediums[0].share)} of the total` : `No ${measure.many} in this period`}
            </Figure>
          )}
        </section>
      ) : null}

      {report.visits?.status === 'ok' && (
        <section aria-label="Visits" className="grid gap-3 sm:grid-cols-3 print:grid-cols-3">
          <Figure label="Visits" value={formatNumber(report.visits.total)}>
            Visits through DevRel links, counted by {measure.tool} traffic analytics
          </Figure>
          <Figure label="Visits that signed up" value={report.visits.rate === null ? '—' : formatPercent(report.visits.rate)}>
            {activations.status === 'ok' ? formatNumber(activations.total) : 0} {measure.many} from {formatNumber(report.visits.total)} visits
          </Figure>
        </section>
      )}

      <Section title="What this means">
        <ul className="flex list-disc flex-col gap-2 pl-5 text-base">
          {report.summary.map((line) => (
            <li key={line}>{line}</li>
          ))}
          {report.context && <li className="text-muted">{report.context}</li>}
        </ul>
      </Section>

      {activations.status === 'ok' ? (
        <Section title="Activations per day">
          <p className="text-sm text-muted">
            {capitalize(measure.many)} {measure.preposition} {report.destination} through DevRel links, each day of the period.
          </p>
          {activations.total > 0 ? (
            <ActivationsChart activations={activations} height={220} />
          ) : (
            <Missing>No {measure.many} in this period.</Missing>
          )}
        </Section>
      ) : (
        <Missing>DevRel attribution activations: {activations.reason}</Missing>
      )}

      {/* Details */}
      {activations.status === 'ok' && activations.total > 0 && (
        <Section title={`Where the ${measure.many} came from`} newPage>
          <div className="grid gap-6 sm:grid-cols-2 print:grid-cols-2">
            <div className="flex flex-col gap-3 break-inside-avoid">
              <h3 className="font-semibold">By source</h3>
              <SourceBars activations={activations} limit={8} />
            </div>
            <div className="flex flex-col gap-3 break-inside-avoid">
              <h3 className="font-semibold">By medium</h3>
              <BarList rows={activations.mediums.slice(0, 8)} />
            </div>
          </div>
          <div className="break-inside-avoid">
            <h3 className="mb-2 font-semibold">Top DevRel activities</h3>
            <DataTable
              table={{
                columns: ['Source', 'Medium', capitalize(measure.many), 'Share'],
                textColumns: 2,
                rows: activations.pairs.slice(0, MAX_PAIRS).map((row) => [row.source, row.medium, formatNumber(row.value), formatPercent(row.share)]),
              }}
            />
          </div>
        </Section>
      )}

      <Section title="CLI installs, for context" newPage>
        <NotAttributed />
        {installs.status === 'ok' ? (
          <>
            <p className="text-sm text-muted">
              Downloads on each install platform in the same period, from its public statistics. They show how the CLI is installed, not
              what DevRel drove.
            </p>
            <DataTable
              table={{
                columns: ['Platform', 'Note', 'Installs', 'Share', ...(baselines ? ['Pre-launch baseline'] : [])],
                textColumns: 2,
                wrapText: true,
                rows: installs.platforms.map((p) => [
                  p.label,
                  p.note ?? '',
                  p.value === null ? '—' : formatNumber(p.value),
                  p.share === null ? '—' : formatPercent(p.share),
                  ...(baselines ? [p.baseline === undefined ? '—' : `${formatNumber(Math.round(p.baseline))} a day`] : []),
                ]),
              }}
            />
          </>
        ) : (
          <Missing>{installs.reason}</Missing>
        )}
      </Section>

      <Section title="How these numbers are measured">
        <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm text-muted">
          <li>
            <span className="text-ink">Activations</span> are {measure.many} {measure.preposition} {report.destination ?? 'the product page'}{' '}
            that came through a DevRel link, counted by {measure.tool}. Only links with DevRel&apos;s campaign and marker count; utm_source and utm_medium say where
            each link was posted.
          </li>
          {report.visits && (
            <li>
              <span className="text-ink">Visits</span> are sessions that arrived through a DevRel link (utm_campaign), counted by{' '}
              {measure.tool} traffic analytics. The share that signed up is the period&apos;s {measure.many} divided by its visits.
            </li>
          )}
          <li>
            Reports cover {PERIOD_DAYS} days.{' '}
            {period.number !== null
              ? `They are counted from launch, so period 1 is the launch day and the ${PERIOD_DAYS - 1} days after it.`
              : 'This one covers the 30 days up to the day before it was prepared.'}{' '}
            Each is compared with the {PERIOD_DAYS} days before it.
          </li>
          <li>
            <span className="text-ink">Installs</span> are downloads as each platform counts them (npm, PyPI, Docker Hub and others). They
            include CI runs, reinstalls and automated downloads, so they are not unique users. {NOT_ATTRIBUTED}.
            {baselines && " The pre-launch baseline is each platform's average a day before launch, when no real user could have installed."}
          </li>
        </ul>
      </Section>
    </article>
  );
}
