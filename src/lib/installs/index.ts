// Installs for the current data mode. Call from a server component after
// `await connection()`: the sample data ends today and the local file can
// change at any time.

import { today } from '../dates';
import { dataMode } from '../data/mode';
import { readInstallsFile } from './local';
import { sampleInstalls } from './sample';
import type { InstallsConfig, InstallsResult } from './types';

export async function getInstalls(config: InstallsConfig): Promise<InstallsResult> {
  const mode = dataMode();
  if (mode === 'sample') return { status: 'ok', data: sampleInstalls(config, today()) };
  if (mode === 'local') {
    const data = await readInstallsFile();
    return data && (data.daily.length > 0 || data.snapshots.length > 0) ? { status: 'ok', data } : { status: 'empty' };
  }
  return { status: 'unsupported', mode };
}

export * from './types';
