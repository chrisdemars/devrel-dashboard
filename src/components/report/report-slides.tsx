import type { ReactNode } from 'react';
import { BarList } from '@/components/charts/bar-list';
import { cx } from '@/components/ui/cx';
import { formatNumber, formatPercent } from '@/lib/format';
import { NOT_ATTRIBUTED, type ReportData } from '@/lib/report';
import { ActivationsChart, ChangeLine, Missing, NotAttributed, PeriodLine } from './parts';

/** Slides are laid out at 960×540 and captured at 2× for 1920×1080 PNGs. */
export const SLIDE_WIDTH = 960;
export const SLIDE_HEIGHT = 540;

interface SlideProps {
  /** File name of the PNG, without the number or extension: `npm run report` numbers the slides in order. */
  name: string;
  title: string;
  report: ReportData;
  /** Where the numbers come from, in the slide's footer. */
  source: string;
  children: ReactNode;
}

/** One 16:9 slide, in the light theme, with its title, period and source on it. */
function Slide({ name, title, report, source, children }: SlideProps) {
  return (
    <section
      data-slide={name}
      data-theme="light"
      style={{ width: SLIDE_WIDTH, height: SLIDE_HEIGHT }}
      className="flex shrink-0 flex-col gap-5 overflow-hidden bg-page p-10 text-ink shadow-sm ring-1 ring-line print:break-after-page print:shadow-none print:ring-0"
    >
      <header className="flex flex-col gap-1">
        <p className="font-mono text-[0.6rem] tracking-[0.18em] text-muted uppercase">
          {report.org} · DevRel impact · <PeriodLine report={report} />
        </p>
        <h2 className="text-3xl font-bold tracking-tight">{title}</h2>
      </header>
      <div className="flex min-h-0 flex-1 flex-col justify-center">{children}</div>
      <footer className="font-mono text-[0.55rem] tracking-[0.12em] text-muted uppercase">{source}</footer>
    </section>
  );
}

function Big({ value, label, className }: { value: string; label: ReactNode; className?: string }) {
  return (
    <div className={cx('flex flex-col gap-1', className)}>
      <p className="text-6xl font-bold tracking-tight text-accent tabular-nums">{value}</p>
      <p className="text-base text-muted">{label}</p>
    </div>
  );
}

/** The slide-ready images: one slide per headline or key chart. */
export function ReportSlides({ report }: { report: ReportData & { sample: boolean } }) {
  const { activations, installs, period } = report;
  const sample = report.sample ? ' · Sample data, not real' : '';
  const { measure } = report;
  const ACTIVATIONS_SOURCE = `Source: ${measure.tool}, ${measure.many} through DevRel links (utm_campaign and marker)`;

  return (
    <div className="flex flex-col items-center gap-8">
      <Slide name="headline" title="DevRel Attribution Activations" report={report} source={`${ACTIVATIONS_SOURCE}${sample}`}>
        {activations.status === 'ok' ? (
          <div className="flex flex-col gap-6">
            <Big
              value={formatNumber(activations.total)}
              label={
                <>
                  {measure.many} {measure.preposition} {report.destination} through DevRel links ·{' '}
                  <ChangeLine activations={activations} launch={period.number === 1} many={measure.many} />
                </>
              }
            />
            <ul className="flex list-disc flex-col gap-1.5 pl-5 text-lg">
              {report.summary.slice(1, 4).map((line) => (
                  <li key={line}>{line}</li>
                ))}
            </ul>
          </div>
        ) : (
          <Missing>DevRel attribution activations: {activations.reason}</Missing>
        )}
      </Slide>

      {activations.status === 'ok' && activations.total > 0 && (
        <>
          <Slide name="activations-per-day" title="Activations per day" report={report} source={`${ACTIVATIONS_SOURCE}${sample}`}>
            <ActivationsChart activations={activations} height={340} />
          </Slide>

          <Slide name="top-sources" title={`Where the ${measure.many} came from`} report={report} source={`${ACTIVATIONS_SOURCE}${sample}`}>
            <div className="text-base">
              <BarList rows={activations.sources.slice(0, 6)} />
            </div>
          </Slide>

          {(activations.launchWeek || activations.launchPeriod !== undefined) && (
            <Slide
              name="launch"
              title={activations.launchWeek ? 'Launch week' : 'Since launch'}
              report={report}
              source={`${ACTIVATIONS_SOURCE}${sample}`}
            >
              <div className="grid grid-cols-3 gap-8">
                {activations.launchWeek ? (
                  <>
                    <Big value={formatNumber(activations.launchWeek.total)} label={`in the first ${activations.launchWeek.days} days`} />
                    <Big value={formatPercent(activations.launchWeek.share)} label="of the launch period" />
                    <Big value={formatNumber(activations.total)} label="across the launch period" />
                  </>
                ) : (
                  <>
                    <Big value={formatNumber(activations.launchPeriod!)} label="in the launch period" />
                    <Big value={formatNumber(activations.total)} label="in this period" />
                    <Big
                      value={activations.launchPeriod! > 0 ? formatPercent(activations.total / activations.launchPeriod!) : '—'}
                      label="of the launch period's level"
                    />
                  </>
                )}
              </div>
            </Slide>
          )}
        </>
      )}

      {installs.status === 'ok' && installs.counted > 0 && (
        <Slide name="installs-context" title="CLI installs, for context" report={report} source={`Source: each platform's public download statistics${sample}`}>
          <div className="flex flex-col gap-4 text-base">
            <NotAttributed />
            <BarList
              rows={installs.platforms
                .filter((p) => p.value !== null)
                .map((p) => ({ label: p.label, value: p.value!, share: p.share ?? undefined }))
                .sort((a, b) => b.value - a.value)}
            />
            <p className="text-xs text-muted">
              Downloads as each platform counts them, including CI and automated downloads. {NOT_ATTRIBUTED}.
            </p>
          </div>
        </Slide>
      )}
    </div>
  );
}
