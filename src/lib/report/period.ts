// The 30-day periods a report covers. With a launch date (installs.launch)
// they are counted from launch: period 1 is the launch day and the 29 days
// after it, period 2 the next 30 days, and so on. Without one, the report
// covers the 30 days up to yesterday.
//
// Days are UTC, like the data. Today is never included: the platforms publish
// a day's numbers the next day.

import { addDays, daysBetween } from '../dates';
import { formatDay } from '../format';

export const PERIOD_DAYS = 30;
/** Launch week: the first days of period 1, called out on their own. */
export const LAUNCH_WEEK_DAYS = 7;

export interface ReportPeriod {
  /** 1 for the launch period, 2 for the next 30 days, …; null without a launch date. */
  number: number | null;
  from: string;
  /** The last day included: the period's last day, or yesterday while it is still running. */
  to: string;
  /** The period's last day when it is over. */
  end: string;
  /** False while the period is still running. */
  complete: boolean;
  /** False before the period has started (e.g. before launch). */
  started: boolean;
}

function period(launch: string, number: number, today: string): ReportPeriod {
  const from = addDays(launch, PERIOD_DAYS * (number - 1));
  const end = addDays(from, PERIOD_DAYS - 1);
  const yesterday = addDays(today, -1);
  return {
    number,
    from,
    end,
    to: end < yesterday ? end : yesterday,
    complete: end < today,
    started: from < today,
  };
}

/** The latest period that is over, or period 1 while it is still running. */
export function latestPeriodNumber(launch: string, today: string): number {
  const days = daysBetween(launch, today);
  return Math.max(1, Math.floor(days / PERIOD_DAYS));
}

/**
 * The period to report on. `requested` is a period number from the URL or the
 * command line; anything missing or invalid means the latest finished period.
 * A period that has not started yet is clamped to the latest one.
 */
export function reportPeriod(launch: string | undefined, today: string, requested?: string | number | null): ReportPeriod {
  const yesterday = addDays(today, -1);
  if (!launch) {
    return { number: null, from: addDays(yesterday, -(PERIOD_DAYS - 1)), to: yesterday, end: yesterday, complete: true, started: true };
  }
  const latest = latestPeriodNumber(launch, today);
  // The period running today is the last one that can be asked for.
  const running = availablePeriods(launch, today).length;
  const wanted = Number(requested);
  const number = requested != null && Number.isInteger(wanted) && wanted >= 1 ? Math.min(wanted, running) : latest;
  return period(launch, number, today);
}

/** The 30 days before a period: the previous period, or the 30 days before launch for period 1. */
export function previousPeriod(current: ReportPeriod): { from: string; to: string } {
  return { from: addDays(current.from, -PERIOD_DAYS), to: addDays(current.from, -1) };
}

/** Launch week: the first LAUNCH_WEEK_DAYS days of period 1, as far as they have happened. */
export function launchWeek(current: ReportPeriod): { from: string; to: string } | null {
  if (current.number !== 1 || !current.started) return null;
  const end = addDays(current.from, LAUNCH_WEEK_DAYS - 1);
  return { from: current.from, to: end < current.to ? end : current.to };
}

/** "Period 2: Jan 8 – Feb 6, 2027", "Launch period: …", or "Dec 7, 2026 – Jan 5, 2027". */
export function periodTitle(current: ReportPeriod): string {
  const days = `${formatDay(current.from)} – ${formatDay(current.end)}`;
  if (current.number === null) return days;
  return current.number === 1 ? `Launch period: ${days}` : `Period ${current.number}: ${days}`;
}

/** A file-name-safe label, e.g. "2026-12-09_2027-01-07". */
export function periodSlug(current: ReportPeriod): string {
  return `${current.from}_${current.end}`;
}

/** Every period that can be reported on so far: 1 up to the one running today. */
export function availablePeriods(launch: string | undefined, today: string): number[] {
  if (!launch) return [];
  const running = Math.max(1, Math.floor(daysBetween(launch, today) / PERIOD_DAYS) + 1);
  return Array.from({ length: running }, (_, i) => i + 1);
}
