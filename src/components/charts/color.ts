import { chartColor } from '@/theme/tokens';

/** A series color: a palette position, or null for the neutral "Other" color. */
export function seriesColor(colorIndex: number | null): string {
  return colorIndex === null ? 'var(--neutral)' : chartColor(colorIndex);
}
