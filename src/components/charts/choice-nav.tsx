import Link from 'next/link';
import { cx } from '@/components/ui/cx';

export const CONTROL_LABEL = 'font-mono text-[0.7rem] tracking-[0.14em] uppercase';

interface ChoiceNavProps<T extends string> {
  legend: string;
  options: readonly T[];
  labels: Record<T, string>;
  selected: T;
  /** The URL that selects an option. */
  href: (option: T) => string;
}

/** One group of view options. Each option is a link, so the view lives in the URL and works without JavaScript. */
export function ChoiceNav<T extends string>({ legend, options, labels, selected, href }: ChoiceNavProps<T>) {
  return (
    <nav aria-label={legend} className="flex flex-wrap items-center gap-1">
      <span className={cx(CONTROL_LABEL, 'mr-1 text-muted')}>{legend}</span>
      {options.map((option) => {
        const current = selected === option;
        return (
          <Link
            key={option}
            href={href(option)}
            replace
            scroll={false}
            aria-current={current ? 'true' : undefined}
            className={cx(
              CONTROL_LABEL,
              'rounded-md px-2.5 py-1.5 whitespace-nowrap hover:bg-raised hover:text-ink',
              current ? 'bg-raised text-ink' : 'text-muted',
            )}
          >
            {labels[option]}
          </Link>
        );
      })}
    </nav>
  );
}

/** The row of option groups above a dashboard's charts. */
export function ControlBar({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-card border border-line bg-surface px-4 py-3 print:hidden">
      {children}
    </div>
  );
}
