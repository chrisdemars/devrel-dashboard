import { ChoiceNav, ControlBar } from '@/components/charts/choice-nav';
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

/** The range, interval and split choices, in one row above the charts. */
export function ViewControls({ view }: { view: View }) {
  return (
    <ControlBar>
      <ChoiceNav legend="Range" options={RANGES} labels={RANGE_LABELS} selected={view.range} href={(range) => viewHref(view, { range })} />
      <ChoiceNav
        legend="Interval"
        options={INTERVALS}
        labels={INTERVAL_LABELS}
        selected={view.interval}
        href={(interval) => viewHref(view, { interval })}
      />
      <ChoiceNav legend="Show" options={SPLITS} labels={SPLIT_LABELS} selected={view.split} href={(split) => viewHref(view, { split })} />
    </ControlBar>
  );
}
