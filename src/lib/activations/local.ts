// Collected activations, read from data/activations.json (gitignored):
//
//   {
//     "updated": "2026-12-07T18:00:00Z",
//     "rows": [{ "date": "2026-12-07", "source": "linkedin", "medium": "social", "count": 12 }]
//   }

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { isDay } from '../dates';
import { normalizeLabel } from './links';
import type { ActivationRow } from './types';

export const ACTIVATIONS_FILE = path.join('data', 'activations.json');
/** DevRel visits, when they are collected apart from sign-ups. Same format: source and medium are the tool's labels. */
export const VISITS_FILE = path.join('data', 'visits.json');

const fileSchema = z.object({
  updated: z.string().optional(),
  rows: z.array(
    z.object({
      date: z.string().refine(isDay, 'must be a date written as YYYY-MM-DD'),
      source: z.string().nullish(),
      medium: z.string().nullish(),
      count: z.number().int().nonnegative(),
    }),
  ),
});

/** Merges rows for the same day, source and medium, after cleaning up the labels. */
export function mergeRows(rows: { date: string; source?: string | null; medium?: string | null; count: number }[]): ActivationRow[] {
  const merged = new Map<string, ActivationRow>();
  for (const row of rows) {
    const source = normalizeLabel(row.source);
    const medium = normalizeLabel(row.medium);
    const key = `${row.date}|${source}|${medium}`;
    const existing = merged.get(key);
    if (existing) existing.count += row.count;
    else merged.set(key, { date: row.date, source, medium, count: row.count });
  }
  return [...merged.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** Validates the file's contents. Throws with the reason when they are not valid. */
export function parseActivationsFile(text: string, file = ACTIVATIONS_FILE): { rows: ActivationRow[]; updated?: string } {
  const result = fileSchema.safeParse(JSON.parse(text));
  if (!result.success) {
    const problems = result.error.issues.map((issue) => `${issue.path.join('.') || 'file'}: ${issue.message}`);
    throw new Error(`${file} is not valid:\n  - ${problems.join('\n  - ')}`);
  }
  return { rows: mergeRows(result.data.rows), updated: result.data.updated };
}

/** The collected activations (or visits, with VISITS_FILE), or null when nothing has been collected yet. */
export async function readActivationsFile(cwd = process.cwd(), file = ACTIVATIONS_FILE): Promise<{ rows: ActivationRow[]; updated?: string } | null> {
  let text: string;
  try {
    // Scoped to data/ by name, so the build does not trace the whole project.
    text = await readFile(path.join(cwd, 'data', path.basename(file)), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
  return parseActivationsFile(text, file);
}
