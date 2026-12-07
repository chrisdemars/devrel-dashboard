// Activations for the current data mode. Call from a server component after
// `await connection()`: the sample data ends today and the local file can
// change at any time.

import { today } from '../dates';
import { dataMode } from '../data/mode';
import { readActivationsFile } from './local';
import { sampleActivations } from './sample';
import type { ActivationsResult } from './types';

export async function getActivations(): Promise<ActivationsResult> {
  const mode = dataMode();
  if (mode === 'sample') return { status: 'ok', rows: sampleActivations(today()) };
  if (mode === 'local') {
    const file = await readActivationsFile();
    return file && file.rows.length > 0 ? { status: 'ok', ...file } : { status: 'empty' };
  }
  return { status: 'unsupported', mode };
}

export * from './types';
