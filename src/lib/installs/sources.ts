// Public statistics for each install platform. Each source has a URL builder
// and a parser; the parsers are pure, so they are tested without the network.
// None of them needs a key. GITHUB_TOKEN in .env is optional and only raises
// GitHub's rate limit.
//
//   npm          https://api.npmjs.org/downloads/range/<from>:<to>/<package>
//   PyPI         https://pypistats.org/api/packages/<package>/system?mirrors=false
//   Docker Hub   https://hub.docker.com/v2/repositories/<namespace>/<name>/
//   GitHub       https://api.github.com/repos/<owner>/<name>/releases

import { z } from 'zod';
import { isDay } from '../dates';

const day = z.string().refine(isDay, 'must be a date written as YYYY-MM-DD');
const count = z.number().int().nonnegative();

function parse<T>(schema: z.ZodType<T>, body: unknown, what: string): T {
  const result = schema.safeParse(body);
  if (!result.success) {
    const problems = result.error.issues.map((issue) => `${issue.path.join('.') || 'response'}: ${issue.message}`);
    throw new Error(`Unexpected ${what} response: ${problems.join('; ')}`);
  }
  return result.data;
}

/** The longest range the npm downloads API returns in one request. */
export const NPM_MAX_DAYS = 540;

export function npmRangeUrl(pkg: string, from: string, to: string): string {
  // Scoped names keep their slash: the API expects /@scope/name.
  return `https://api.npmjs.org/downloads/range/${from}:${to}/${pkg.split('/').map(encodeURIComponent).join('/')}`;
}

const npmRange = z.object({ downloads: z.array(z.object({ day, downloads: count })) });

/** Daily downloads from the npm downloads API. */
export function parseNpmRange(body: unknown): { date: string; count: number }[] {
  return parse(npmRange, body, 'npm downloads').downloads.map((d) => ({ date: d.day, count: d.downloads }));
}

export function pypiSystemUrl(pkg: string): string {
  return `https://pypistats.org/api/packages/${encodeURIComponent(pkg.toLowerCase())}/system?mirrors=false`;
}

const pypiSystem = z.object({ data: z.array(z.object({ category: z.string(), date: day, downloads: count })) });

/**
 * Daily downloads from pypistats.org, without mirrors, counting only those
 * that report an operating system. pip, pipx and uv always send one; most
 * bots and scanners send none (category "null"), so they are left out.
 * pypistats keeps about the last 180 days.
 */
export function parsePypiSystem(body: unknown): { date: string; count: number }[] {
  const byDay = new Map<string, number>();
  for (const row of parse(pypiSystem, body, 'pypistats').data) {
    if (row.category === 'null') continue;
    byDay.set(row.date, (byDay.get(row.date) ?? 0) + row.downloads);
  }
  return [...byDay].map(([date, n]) => ({ date, count: n })).sort((a, b) => a.date.localeCompare(b.date));
}

export function dockerHubUrl(image: string): string {
  const [namespace, name] = image.split('/');
  return `https://hub.docker.com/v2/repositories/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}/`;
}

/** The image's running pull total from Docker Hub. */
export function parseDockerHub(body: unknown): number {
  return parse(z.object({ pull_count: count }), body, 'Docker Hub').pull_count;
}

export function githubReleasesUrl(repo: string, page: number): string {
  const [owner, name] = repo.split('/');
  return `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/releases?per_page=100&page=${page}`;
}

const githubReleases = z.array(z.object({ assets: z.array(z.object({ download_count: count })) }));

/** Downloads of every asset on one page of releases. */
export function parseGithubReleases(body: unknown): { total: number; releases: number } {
  const releases = parse(githubReleases, body, 'GitHub releases');
  const total = releases.reduce((sum, release) => sum + release.assets.reduce((acc, asset) => acc + asset.download_count, 0), 0);
  return { total, releases: releases.length };
}

export type FetchJson = (url: string, headers?: Record<string, string>) => Promise<unknown>;

/** GET a URL and parse the JSON body. Throws with the status on any error response. */
export const fetchJson: FetchJson = async (url, headers = {}) => {
  const response = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'devrel-dashboard', ...headers } });
  if (!response.ok) throw new Error(`${url} answered ${response.status} ${response.statusText}`);
  return response.json();
};
