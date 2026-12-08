// Installs for the current data mode. Call from a server component after
// `await connection()`: the sample data ends today and the collected file
// can change at any time.

import { today } from '../dates';
import { dataMode } from '../data/mode';
import { readDataBlob } from '../data/blobs';
import { INSTALLS_FILE, parseInstallsFile, readInstallsFile } from './local';
import { sampleInstalls } from './sample';
import type { InstallsConfig, InstallsResult } from './types';

export async function getInstalls(config: InstallsConfig): Promise<InstallsResult> {
  const mode = dataMode();
  if (mode === 'sample') return { status: 'ok', data: sampleInstalls(config, today()) };
  if (mode === 'local' || mode === 'netlify') {
    const data = mode === 'local' ? await readInstallsFile() : await readInstallsBlob();
    return data && (data.daily.length > 0 || data.snapshots.length > 0) ? { status: 'ok', data } : { status: 'empty' };
  }
  return { status: 'unsupported', mode };
}

async function readInstallsBlob() {
  const text = await readDataBlob(INSTALLS_FILE);
  return text === null ? null : parseInstallsFile(text);
}

export * from './types';
