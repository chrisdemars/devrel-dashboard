// Activations for the current data mode. Call from a server component after
// `await connection()`: the sample data ends today and the collected file
// can change at any time.

import { today } from '../dates';
import { dataMode } from '../data/mode';
import { readDataBlob } from '../data/blobs';
import { ACTIVATIONS_FILE, parseActivationsFile, readActivationsFile } from './local';
import { sampleActivations } from './sample';
import type { ActivationsResult } from './types';

export async function getActivations(): Promise<ActivationsResult> {
  const mode = dataMode();
  if (mode === 'sample') return { status: 'ok', rows: sampleActivations(today()) };
  if (mode === 'local' || mode === 'netlify') {
    const file = mode === 'local' ? await readActivationsFile() : await readActivationsBlob();
    if (!file) return { status: 'empty' };
    return file.rows.length > 0 ? { status: 'ok', ...file } : { status: 'none', updated: file.updated };
  }
  return { status: 'unsupported', mode };
}

async function readActivationsBlob() {
  const text = await readDataBlob(ACTIVATIONS_FILE);
  return text === null ? null : parseActivationsFile(text);
}

export * from './types';
