// The report for one period, from the current data mode. Call from a server
// component after `await connection()`.

import { getActivations, getVisits } from '../activations';
import config from '../config';
import { dataMode } from '../data/mode';
import { today } from '../dates';
import { getInstalls } from '../installs';
import { buildReport, type ReportData } from './build';
import { reportPeriod } from './period';

export async function getReport(requestedPeriod?: string | null): Promise<ReportData & { sample: boolean }> {
  const day = today();
  const period = reportPeriod(config.installs?.launch, day, requestedPeriod);
  const [activations, installs, visits] = await Promise.all([
    config.activations ? getActivations(config.activations.exclude) : null,
    config.installs ? getInstalls(config.installs) : null,
    config.activations?.hubspot?.visits ? getVisits(config.activations.exclude) : null,
  ]);
  return { ...buildReport({ config, period, activations, installs, visits }), sample: dataMode() === 'sample' };
}

export * from './build';
export * from './period';
