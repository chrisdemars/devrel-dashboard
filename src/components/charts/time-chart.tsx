'use client';

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatNumber } from '@/lib/format';
import { seriesColor } from './color';

export interface TimeSeries {
  key: string;
  label: string;
  /** Palette position, or null for "Other". */
  colorIndex: number | null;
}

export interface TimeRow {
  /** Axis label. */
  label: string;
  /** Tooltip heading. */
  period: string;
  values: Record<string, number>;
}

interface TimeChartProps {
  series: TimeSeries[];
  rows: TimeRow[];
  /** Read out by screen readers in place of the drawing. The table under the chart has the numbers. */
  label: string;
  /** Height in pixels. 280 by default. */
  height?: number;
  /** Axis text size in pixels. 11 by default; larger for slides. */
  fontSize?: number;
}

const AXIS = { fill: 'var(--muted)', fontSize: 11 };
const HEIGHT = 280;

interface TipProps {
  active?: boolean;
  payload?: { payload?: TimeRow }[];
  series: TimeSeries[];
}

/** One readout for every series in the hovered period. Values lead; names follow. Top of the stack first. */
function Tip({ active, payload, series }: TipProps) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  const sum = series.reduce((acc, { key }) => acc + (row.values[key] ?? 0), 0);
  // A series with no entry has no numbers for this period: shown as "—", never as 0.
  const shown = (key: string) => (key in row.values ? formatNumber(row.values[key]) : '—');

  return (
    <div className="rounded-md border border-line bg-raised px-3 py-2 text-sm shadow-lg">
      <p className="mb-1.5 font-mono text-[0.7rem] tracking-wider text-muted uppercase">{row.period}</p>
      <ul className="flex flex-col gap-1">
        {[...series].reverse().map(({ key, label, colorIndex }) => (
          <li key={key} className="flex items-center gap-2">
            <span aria-hidden="true" className="size-2.5 rounded-xs" style={{ background: seriesColor(colorIndex) }} />
            <span className="font-semibold tabular-nums">{shown(key)}</span>
            <span className="text-muted">{label}</span>
          </li>
        ))}
      </ul>
      {series.length > 1 && (
        <p className="mt-1.5 border-t border-line pt-1.5">
          <span className="font-semibold tabular-nums">{formatNumber(sum)}</span> <span className="text-muted">Total</span>
        </p>
      )}
    </div>
  );
}

/** Columns over time, stacked when there is more than one series. Colors and text come from the theme tokens. */
export function TimeChart({ series, rows, label, height = HEIGHT, fontSize = AXIS.fontSize }: TimeChartProps) {
  const data = rows.map((row) => ({ ...row, ...row.values }));
  const last = series.length - 1;
  const tick = { ...AXIS, fontSize };

  return (
    <div role="img" aria-label={label} style={{ height }} className="w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="20%" accessibilityLayer={false}>
          <CartesianGrid vertical={false} stroke="var(--line)" />
          <XAxis dataKey="label" tick={tick} tickLine={false} axisLine={{ stroke: 'var(--line)' }} minTickGap={24} />
          <YAxis tick={tick} tickLine={false} axisLine={false} width={Math.round(fontSize * 4)} tickFormatter={formatNumber} allowDecimals={false} />
          <Tooltip content={<Tip series={series} />} cursor={{ fill: 'var(--raised)', opacity: 0.6 }} isAnimationActive={false} />
          {series.map(({ key, colorIndex }, i) => (
            <Bar
              key={key}
              dataKey={key}
              stackId="stack"
              maxBarSize={Math.round(fontSize * 2.5)}
              fill={seriesColor(colorIndex)}
              // A surface-colored edge leaves a gap between the segments of a stack.
              stroke="var(--surface)"
              strokeWidth={series.length > 1 ? 1 : 0}
              radius={i === last ? [4, 4, 0, 0] : 0}
              isAnimationActive={false}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
