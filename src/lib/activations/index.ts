// Activations for the current data mode. Call from a server component after
// `await connection()`: the sample data ends today and the collected file
// can change at any time.

import { today } from '../dates';
import { dataMode } from '../data/mode';
import { readDataBlob } from '../data/blobs';
import { ACTIVATIONS_FILE, VISITS_FILE, parseActivationsFile, readActivationsFile } from './local';
import { normalizeLabel } from './links';
import { sampleActivations, sampleVisits } from './sample';
import type { ActivationRow, ActivationsResult } from './types';

/** Leaves out rows whose source is in `exclude` (compared like labels: trimmed, lowercase). */
export function withoutSources(rows: ActivationRow[], exclude: readonly string[] = []): ActivationRow[] {
  if (exclude.length === 0) return rows;
  const skip = new Set(exclude.map(normalizeLabel));
  return rows.filter((row) => !skip.has(row.source));
}

/** A collected file as a result, after leaving out excluded sources. */
function fromFile(file: { rows: ActivationRow[]; updated?: string } | null, exclude: readonly string[]): ActivationsResult {
  if (!file) return { status: 'empty' };
  const rows = withoutSources(file.rows, exclude);
  return rows.length > 0 ? { status: 'ok', rows, updated: file.updated } : { status: 'none', updated: file.updated };
}

/** DevRel activations. `exclude` leaves out sources such as your own test clicks (activations.exclude). */
export async function getActivations(exclude: readonly string[] = []): Promise<ActivationsResult> {
  const mode = dataMode();
  if (mode === 'sample') return { status: 'ok', rows: withoutSources(sampleActivations(today()), exclude) };
  if (mode === 'local' || mode === 'netlify') {
    return fromFile(mode === 'local' ? await readActivationsFile() : await readActivationsBlob(), exclude);
  }
  return { status: 'unsupported', mode };
}

/** DevRel visits, collected apart from sign-ups (activations.hubspot.visits). Same statuses as activations. */
export async function getVisits(exclude: readonly string[] = []): Promise<ActivationsResult> {
  const mode = dataMode();
  if (mode === 'sample') return { status: 'ok', rows: withoutSources(sampleVisits(today()), exclude) };
  if (mode === 'local' || mode === 'netlify') {
    return fromFile(mode === 'local' ? await readActivationsFile(undefined, VISITS_FILE) : await readBlob(VISITS_FILE), exclude);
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
