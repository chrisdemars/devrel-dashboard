// Activations for the current data mode. Call from a server component after
// `await connection()`: the sample data ends today and the collected file
// can change at any time.

import { today } from '../dates';
import { dataMode } from '../data/mode';
import { readDataBlob } from '../data/blobs';
import { ACTIVATIONS_FILE, VISITS_FILE, parseActivationsFile, readActivationsFile } from './local';
import { sampleActivations, sampleVisits } from './sample';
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

/** DevRel visits, collected apart from sign-ups (activations.hubspot.visits). Same statuses as activations. */
export async function getVisits(): Promise<ActivationsResult> {
  const mode = dataMode();
  if (mode === 'sample') return { status: 'ok', rows: sampleVisits(today()) };
  if (mode === 'local' || mode === 'netlify') {
    const file = mode === 'local' ? await readActivationsFile(undefined, VISITS_FILE) : await readBlob(VISITS_FILE);
    if (!file) return { status: 'empty' };
    return file.rows.length > 0 ? { status: 'ok', ...file } : { status: 'none', updated: file.updated };
  }
  return { status: 'unsupported', mode };
}

async function readBlob(file: string) {
  const text = await readDataBlob(file);
  return text === null ? null : parseActivationsFile(text, file);
}

async function readActivationsBlob() {
  return readBlob(ACTIVATIONS_FILE);
}

export * from './types';
