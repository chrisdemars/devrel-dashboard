import Link from 'next/link';
import { cx } from '@/components/ui/cx';
import {
  INTERVALS,
  INTERVAL_LABELS,
  RANGES,
  RANGE_LABELS,
  SPLITS,
  SPLIT_LABELS,
  viewHref,
  type View,
} from '@/lib/activations/view';

const LABEL = 'font-mono text-[0.7rem] tracking-[0.14em] uppercase';

interface ChoiceProps<K extends keyof View> {
  name: K;
  legend: string;
  options: readonly View[K][];
  labels: Record<View[K], string>;
  view: View;
}

/** One group of options. Each option is a link, so the view lives in the URL and works without JavaScript. */
function Choice<K extends keyof View>({ name, legend, options, labels, view }: ChoiceProps<K>) {
  return (
    <nav aria-label={legend} className="flex flex-wrap items-center gap-1">
      <span className={cx(LABEL, 'mr-1 text-muted')}>{legend}</span>
      {options.map((option) => {
        const selected = view[name] === option;
        return (
          <Link
            key={option}
            href={viewHref(view, { [name]: option })}
            replace
            scroll={false}
            aria-current={selected ? 'true' : undefined}
            className={cx(
              LABEL,
              'rounded-md px-2.5 py-1.5 whitespace-nowrap hover:bg-raised hover:text-ink',
              selected ? 'bg-raised text-ink' : 'text-muted',
            )}
          >
            {labels[option]}
          </Link>
        );
      })}
    </nav>
  );
}

/** The range, interval and split choices, in one row above the charts. */
export function ViewControls({ view }: { view: View }) {
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-card border border-line bg-surface px-4 py-3 print:hidden">
      <Choice name="range" legend="Range" options={RANGES} labels={RANGE_LABELS} view={view} />
      <Choice name="interval" legend="Interval" options={INTERVALS} labels={INTERVAL_LABELS} view={view} />
      <Choice name="split" legend="Show" options={SPLITS} labels={SPLIT_LABELS} view={view} />
    </div>
  );
}
