// Generated installs for the sample data mode: a fictional year for every
// platform in the config that has public numbers. Daily platforms get daily
// counts; running-total platforms get a daily snapshot of their total, as the
// collector would store them. The same day always gets the same numbers.

import { unit } from '../activations/sample';
import { addDays, eachDay } from '../dates';
import type { InstallsData, InstallsConfig } from './types';
import { isDailySource } from './types';

const DAYS = 365;
/** Typical installs a weekday for each platform with data, in config order. */
const BASES = [140, 60, 45, 25, 15, 10, 6, 4];

/** A year of sample installs, ending on `lastDay`. */
export function sampleInstalls(config: InstallsConfig, lastDay: string): InstallsData {
  const firstDay = addDays(lastDay, -(DAYS - 1));
  const data: InstallsData = { daily: [], snapshots: [] };
  const counted = config.platforms.filter((p) => p.source.type !== 'none');

  counted.forEach((platform, index) => {
    const { source } = platform;
    if (source.type === 'none') return;
    const base = BASES[Math.min(index, BASES.length - 1)];
    // Running totals start where the package already was before the year began.
    const totals = new Map(source.packages.map((pkg) => [pkg, Math.round(base * 120 * (0.5 + unit(`${platform.id}|${pkg}|start`)))]));

    eachDay(firstDay, lastDay).forEach((date, i) => {
      const growth = 0.4 + (i / DAYS) * 1.0;
      const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
      const weekend = weekday === 0 || weekday === 6 ? 0.55 : 1;

      source.packages.forEach((pkg, p) => {
        const share = p === 0 ? 1 : 0.25; // later names are aliases with fewer installs
        const noise = unit(`${date}|${platform.id}|${pkg}|noise`);
        const spike = unit(`${date}|${platform.id}|${pkg}|spike`) < 0.03 ? 3 : 1;
        const count = Math.floor(base * share * growth * weekend * spike * (0.6 + noise * 0.8));
        if (isDailySource(source.type)) {
          data.daily.push({ date, platform: platform.id, package: pkg, count });
        } else {
          const total = totals.get(pkg)! + count;
          totals.set(pkg, total);
          data.snapshots.push({ date, platform: platform.id, package: pkg, total });
        }
      });
    });
  });

  return data;
}
