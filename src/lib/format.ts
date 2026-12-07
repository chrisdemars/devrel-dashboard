// Number and date formatting shared by the dashboards.

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 0 });

/** 1284 → "1,284", 12900 → "12.9K", 4200000 → "4.2M". */
export function formatNumber(value: number): string {
  return Math.abs(value) < 10_000 ? whole.format(value) : compact.format(value);
}

/** 0.384 → "38%". */
export function formatPercent(fraction: number): string {
  return percent.format(fraction);
}

export interface Delta {
  direction: 'up' | 'down' | 'flat';
  /** Signed text, e.g. "+22%", "−5%" or "0%". */
  text: string;
  /** Whether the change is good, bad or neither. More is better. */
  tone: 'positive' | 'negative' | 'neutral';
}

/** Describes the change from `previous` to `current`, or undefined when there is no base to compare with. */
export function describeChange(previous: number, current: number): Delta | undefined {
  if (!Number.isFinite(previous) || !Number.isFinite(current) || previous === 0) return undefined;
  const rounded = Math.round(((current - previous) / Math.abs(previous)) * 100);
  if (rounded === 0) return { direction: 'flat', text: '0%', tone: 'neutral' };
  const up = rounded > 0;
  return {
    direction: up ? 'up' : 'down',
    text: `${up ? '+' : '−'}${whole.format(Math.abs(rounded))}%`,
    tone: up ? 'positive' : 'negative',
  };
}

const longDay = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const shortDay = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** '2026-12-15' → "Dec 15, 2026". */
export function formatDay(value: string): string {
  return longDay.format(new Date(`${value}T00:00:00Z`));
}

/** '2026-12-15' → "Dec 15". For axis labels. */
export function formatShortDay(value: string): string {
  return shortDay.format(new Date(`${value}T00:00:00Z`));
}

/** "Dec 15, 2026 – Mar 15, 2027", or one date when both ends are the same day. */
export function formatDayRange(from: string, to: string): string {
  return from === to ? formatDay(from) : `${formatDay(from)} – ${formatDay(to)}`;
}
