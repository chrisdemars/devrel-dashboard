// Collects CLI installs by platform into data/installs.json, from each
// platform's public statistics (see src/lib/installs/sources.ts).
//
//   npm run collect:installs
//
// Run it at least once a day, just before midnight UTC, or as often as every
// hour: Docker Hub and GitHub only give a running total, so their daily
// numbers come from the last snapshot of each UTC day (a run up to 3 hours
// after midnight still closes the day before, if nothing else did). npm and PyPI give daily counts, and each run fetches them
// again. No key is needed; GITHUB_TOKEN in .env is optional and only raises
// GitHub's rate limit.

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import config from '../src/lib/config';
import { collectPlatform, mergeCollected, type Collected } from '../src/lib/installs/collect';
import { INSTALLS_FILE, readInstallsFile } from '../src/lib/installs/local';
import { fetchJson } from '../src/lib/installs/sources';

function fail(message: string): never {
  console.error(`collect:installs: ${message}`);
  process.exit(1);
}

async function main() {
  const installs = config.installs;
  if (!installs) fail('add an "installs" section to config/devrel.config.ts first.');

  const now = new Date();
  const fresh: Collected = { daily: [], snapshots: [] };
  const failed: string[] = [];

  for (const platform of installs.platforms) {
    if (platform.source.type === 'none') {
      console.log(`  ${platform.label}: no public data`);
      continue;
    }
    try {
      const collected = await collectPlatform(platform, now, fetchJson, process.env);
      fresh.daily.push(...collected.daily);
      fresh.snapshots.push(...collected.snapshots);
      const days = collected.daily.length;
      console.log(`  ${platform.label}: ${days > 0 ? `${days} daily counts` : `${collected.snapshots.length} snapshot(s)`}`);
    } catch (error) {
      failed.push(platform.label);
      console.error(`  ${platform.label}: failed. ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  // Save whatever was collected, even when a platform failed.
  const data = mergeCollected(await readInstallsFile(), fresh, new Date().toISOString());
  const file = path.join(process.cwd(), INSTALLS_FILE);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(data, null, 2)}\n`);
  console.log(`collect:installs: saved to ${INSTALLS_FILE}.`);

  if (failed.length > 0) fail(`could not collect ${failed.join(', ')}. Run it again later.`);
}

main().catch((error: unknown) => fail(error instanceof Error ? error.message : String(error)));
