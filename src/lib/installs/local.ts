// Collected installs, read from data/installs.json (gitignored), which
// `npm run collect:installs` writes:
//
//   {
//     "updated": "2026-12-07T18:00:00Z",
//     "daily": [{ "date": "2026-12-06", "platform": "npm", "package": "acme-cli", "count": 245 }],
//     "snapshots": [{ "date": "2026-12-07", "platform": "docker", "package": "acme/cli", "total": 3819 }]
//   }
//
// "daily" holds platforms that report a count per day (npm, PyPI);
// "snapshots" holds running totals read once a day (Docker Hub, GitHub releases).

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { isDay } from '../dates';
import type { InstallsData } from './types';

export const INSTALLS_FILE = path.join('data', 'installs.json');

const date = z.string().refine(isDay, 'must be a date written as YYYY-MM-DD');
const name = z.string().trim().min(1);
const count = z.number().int().nonnegative();

const fileSchema = z.object({
  updated: z.string().optional(),
  daily: z.array(z.object({ date, platform: name, package: name, count })).default([]),
  snapshots: z.array(z.object({ date, platform: name, package: name, total: count })).default([]),
});

/** Validates the file's contents. Throws with the reason when they are not valid. */
export function parseInstallsFile(text: string): InstallsData {
  const result = fileSchema.safeParse(JSON.parse(text));
  if (!result.success) {
    const problems = result.error.issues.map((issue) => `${issue.path.join('.') || 'file'}: ${issue.message}`);
    throw new Error(`${INSTALLS_FILE} is not valid:\n  - ${problems.join('\n  - ')}`);
  }
  return result.data;
}

/** The collected installs, or null when nothing has been collected yet. */
export async function readInstallsFile(cwd = process.cwd()): Promise<InstallsData | null> {
  let text: string;
  try {
    text = await readFile(path.join(cwd, INSTALLS_FILE), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
  return parseInstallsFile(text);
}
