// Building blocks shared by the printable report and the slides.

import type { ReactNode } from 'react';
import { BarList } from '@/components/charts/bar-list';
import { TimeChart } from '@/components/charts/time-chart';
import { cx } from '@/components/ui/cx';
import { formatDay, formatDayRange, formatNumber } from '@/lib/format';
import { NOT_ATTRIBUTED, periodTitle, type ActivationsSection, type ReportData } from '@/lib/report';

export const TONE = { positive: 'text-positive', negative: 'text-negative', neutral: 'text-muted' } as const;

/** The period line under the title, with "so far" while the period is still running. */
export function PeriodLine({ report }: { report: ReportData }) {
  const { period } = report;
  return (
    <>
      {periodTitle(period)}
      {!period.started
        ? ' (not started yet)'
        : !period.complete && ` (in progress, through ${formatDay(period.to)})`}
    </>
  );
}

/** A big number with a label and a line under it. */
export function Figure({ label, value, children, className }: { label: string; value: string; children?: ReactNode; className?: string }) {
  return (
    <div className={cx('flex min-w-0 flex-col gap-1.5 rounded-card border border-line bg-surface p-4 break-inside-avoid', className)}>
      <p className="font-mono text-[0.65rem] tracking-[0.16em] text-muted uppercase">{label}</p>
      <p className="truncate text-3xl font-bold tracking-tight tabular-nums">{value}</p>
      {children && <p className="text-xs text-muted">{children}</p>}
    </div>
  );
}

/** The change against the 30 days before, or why there is none. */
export function ChangeLine({
  activations,
  launch,
  many,
}: {
  activations: Extract<ActivationsSection, { status: 'ok' }>;
  launch: boolean;
  /** "visits" or "sign-ups". */
  many: string;
}) {
  const before = launch ? 'the 30 days before launch' : 'the 30 days before';
  if (activations.change) {
    return (
      <>
        <span className={cx('font-semibold', TONE[activations.change.tone])}>{activations.change.text}</span> vs {before} (
        {formatNumber(activations.previous!)})
      </>
    );
  }
  return activations.previous === null ? <>No data for {before}</> : <>
      No {many} in {before} to compare with
    </>;
}

/** Activations per day across the period. */
export function ActivationsChart({ activations, height }: { activations: Extract<ActivationsSection, { status: 'ok' }>; height?: number }) {
  const first = activations.days[0];
  const last = activations.days.at(-1);
  return (
    <TimeChart
      series={[{ key: 'total', label: 'Activations', colorIndex: 0 }]}
      rows={activations.days}
      height={height}
      label={`DevRel attribution activations per day${first && last ? `, ${formatDayRange(first.start, last.start)}` : ''}.`}
    />
  );
}

/** The largest sources, as bars. */
export function SourceBars({ activations, limit }: { activations: Extract<ActivationsSection, { status: 'ok' }>; limit: number }) {
  return <BarList rows={activations.sources.slice(0, limit)} />;
}

/** Shown in place of a section with no numbers. */
export function Missing({ children }: { children: ReactNode }) {
  return <p className="rounded-md bg-raised px-4 py-6 text-center text-sm text-muted">{children}</p>;
}

/** The label that goes on every install number. */
export function NotAttributed({ className }: { className?: string }) {
  return (
    <p className={cx('w-fit rounded-full border border-warning px-3 py-1 font-mono text-[0.65rem] tracking-[0.14em] text-warning uppercase', className)}>
      {NOT_ATTRIBUTED}
    </p>
  );
}
