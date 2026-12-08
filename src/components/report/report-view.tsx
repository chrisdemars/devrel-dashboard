import Link from 'next/link';
import { connection } from 'next/server';
import { ChoiceNav, ControlBar, CONTROL_LABEL } from '@/components/charts/choice-nav';
import { cx } from '@/components/ui/cx';
import config from '@/lib/config';
import { today } from '@/lib/dates';
import { availablePeriods, getReport } from '@/lib/report';
import { ReportDocument } from './report-document';
import { ReportSlides } from './report-slides';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** Period choices and a switch between the document and the slides. Hidden in print and in the downloads. */
function Controls({ selected, view }: { selected: number | null; view: 'document' | 'slides' }) {
  const periods = availablePeriods(config.installs?.launch, today()).map(String);
  const labels = Object.fromEntries(periods.map((p) => [p, p === '1' ? 'Launch period' : `Period ${p}`]));
  const base = view === 'slides' ? '/report/slides' : '/report';
  const query = selected === null ? '' : `?period=${selected}`;

  return (
    <ControlBar>
      {periods.length > 0 && selected !== null && (
        <ChoiceNav legend="Report" options={periods} labels={labels} selected={String(selected)} href={(p) => `${base}?period=${p}`} />
      )}
      <nav aria-label="View" className="flex items-center gap-1">
        {(
          [
            ['document', '/report', 'PDF'],
            ['slides', '/report/slides', 'Slides'],
          ] as const
        ).map(([key, href, label]) => (
          <Link
            key={key}
            href={`${href}${query}`}
            aria-current={view === key ? 'true' : undefined}
            className={cx(CONTROL_LABEL, 'rounded-md px-2.5 py-1.5 hover:bg-raised hover:text-ink', view === key ? 'bg-raised text-ink' : 'text-muted')}
          >
            {label}
          </Link>
        ))}
      </nav>
      <p className="text-xs text-muted">
        Download with <code className="font-mono text-ink">npm run report</code>
      </p>
    </ControlBar>
  );
}

/** The report for the period in the URL (?period=N), as a document or as slides. */
export async function ReportView({ searchParams, view }: { searchParams: SearchParams; view: 'document' | 'slides' }) {
  const params = await searchParams;
  await connection();
  const report = await getReport(first(params.period));

  return (
    <>
      <div className="print:hidden" data-controls>
        <Controls selected={report.period.number} view={view} />
      </div>
      {view === 'slides' ? <ReportSlides report={report} /> : <ReportDocument report={report} prepared={today()} />}
    </>
  );
}
