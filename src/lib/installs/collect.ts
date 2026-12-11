// Pulls each platform's public numbers. Used by scripts/collect-installs.ts;
// the network call is passed in, so tests run offline.

import { addDays, today } from '../dates';
import {
  dockerHubUrl,
  githubReleasesUrl,
  npmRangeUrl,
  parseDockerHub,
  parseGithubReleases,
  parseNpmRange,
  parsePypiSystem,
  pypiSystemUrl,
  type FetchJson,
} from './sources';
import type { DailyCount, InstallsData, Platform, Snapshot } from './types';

/** How far back each run asks npm for. Older days already collected are kept. */
export const NPM_HISTORY_DAYS = 365;
/** GitHub pages through releases 100 at a time; this caps it. */
const MAX_RELEASE_PAGES = 20;

export interface Collected {
  daily: DailyCount[];
  snapshots: Snapshot[];
}

/** Hours after midnight UTC in which a snapshot still counts as the day before's closing total. */
export const SNAPSHOT_GRACE_HOURS = 3;

/**
 * The day a running-total snapshot taken at `now` closes. The last run
 * before midnight UTC closes each day; a run that starts late, shortly after
 * midnight, still closes the day before if no snapshot did.
 */
export function snapshotDay(now: Date): string {
  return today(new Date(now.getTime() - SNAPSHOT_GRACE_HOURS * 3_600_000));
}

/** One platform's numbers, read at `now`. A platform with no public data returns nothing. */
export async function collectPlatform(
  platform: Platform,
  now: Date,
  fetchJson: FetchJson,
  env: Record<string, string | undefined> = {},
): Promise<Collected> {
  const { source } = platform;
  const collected: Collected = { daily: [], snapshots: [] };
  if (source.type === 'none') return collected;
  const day = today(now);
  const closes = snapshotDay(now);

  for (const pkg of source.packages) {
    switch (source.type) {
      case 'npm': {
        const body = await fetchJson(npmRangeUrl(pkg, addDays(day, -(NPM_HISTORY_DAYS - 1)), day));
        for (const row of parseNpmRange(body)) collected.daily.push({ ...row, platform: platform.id, package: pkg });
        break;
      }
      case 'pypi': {
        for (const row of parsePypiSystem(await fetchJson(pypiSystemUrl(pkg)))) {
          collected.daily.push({ ...row, platform: platform.id, package: pkg });
        }
        break;
      }
      case 'docker-hub': {
        const total = parseDockerHub(await fetchJson(dockerHubUrl(pkg)));
        collected.snapshots.push({ date: closes, platform: platform.id, package: pkg, total });
        break;
      }
      case 'github-releases': {
        const token = env.GITHUB_TOKEN?.trim();
        const headers: Record<string, string> = token ? { authorization: `Bearer ${token}` } : {};
        let total = 0;
        for (let page = 1; page <= MAX_RELEASE_PAGES; page++) {
          const result = parseGithubReleases(await fetchJson(githubReleasesUrl(pkg, page), headers));
          total += result.total;
          if (result.releases < 100) break;
        }
        collected.snapshots.push({ date: closes, platform: platform.id, package: pkg, total });
        break;
      }
    }
  }
  return collected;
}

function upsert<T extends { date: string; platform: string; package: string }>(stored: T[], fresh: T[]): T[] {
  const key = (row: T) => `${row.platform}|${row.package}|${row.date}`;
  const merged = new Map(stored.map((row) => [key(row), row]));
  for (const row of fresh) merged.set(key(row), row);
  return [...merged.values()].sort(
    (a, b) => a.platform.localeCompare(b.platform) || a.package.localeCompare(b.package) || a.date.localeCompare(b.date),
  );
}

/**
 * Adds freshly collected numbers to the stored ones. A fresh number replaces
 * the stored one for the same platform, package and day (platforms revise
 * recent days, and a later snapshot on the same day is the better one);
 * everything else is kept, so history older than a platform serves survives.
 *
 * A snapshot taken after its day ended (`updated` is the time of the run, see
 * snapshotDay) only fills a missing day: when collecting several times a day,
 * the last snapshot before midnight closes the day, and runs just after
 * midnight leave it alone.
 */
export function mergeCollected(stored: InstallsData | null, fresh: Collected, updated: string): InstallsData {
  const storedSnapshots = stored?.snapshots ?? [];
  const runDay = today(new Date(updated));
  const has = new Set(storedSnapshots.map((row) => `${row.platform}|${row.package}|${row.date}`));
  const snapshots = fresh.snapshots.filter((row) => row.date >= runDay || !has.has(`${row.platform}|${row.package}|${row.date}`));
  return {
    updated,
    daily: upsert(stored?.daily ?? [], fresh.daily),
    snapshots: upsert(storedSnapshots, snapshots),
  };
}
