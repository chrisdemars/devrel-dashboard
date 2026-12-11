import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { parseConfig } from '../src/lib/config/schema';
import { collectPlatform, mergeCollected, snapshotDay } from '../src/lib/installs/collect';
import { parseInstallsFile, readInstallsFile } from '../src/lib/installs/local';
import { sampleInstalls } from '../src/lib/installs/sample';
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
} from '../src/lib/installs/sources';
import type { InstallsConfig, InstallsData, Platform } from '../src/lib/installs/types';
import {
  installBuckets,
  BASELINE_DAYS,
  installsRange,
  isPrelaunch,
  prelaunchBaseline,
  installsViewHref,
  parseInstallsView,
  platformSeries,
  platformTotals,
  previousTotal,
  snapshotDeltas,
  totalInstalls,
} from '../src/lib/installs/view';

const npm: Platform = { id: 'npm', label: 'npm', source: { type: 'npm', packages: ['@acme/cli', 'acme-cli'] } };
const pypi: Platform = { id: 'pypi', label: 'Python', source: { type: 'pypi', packages: ['acme-cli'] } };
const docker: Platform = { id: 'docker', label: 'Docker', source: { type: 'docker-hub', packages: ['acme/cli'] } };
const github: Platform = { id: 'download', label: 'Download', source: { type: 'github-releases', packages: ['acme/cli'] } };
const brew: Platform = { id: 'brew', label: 'Homebrew', source: { type: 'none', reason: 'Custom tap' } };
const config: InstallsConfig = { platforms: [npm, pypi, docker, github, brew] };

describe('platform sources', () => {
  test('npm: daily downloads, with scoped names keeping their slash', () => {
    expect(npmRangeUrl('@acme/cli', '2026-12-01', '2026-12-07')).toBe('https://api.npmjs.org/downloads/range/2026-12-01:2026-12-07/%40acme/cli');
    expect(
      parseNpmRange({
        start: '2026-12-01',
        end: '2026-12-02',
        package: '@acme/cli',
        downloads: [
          { downloads: 230, day: '2026-12-01' },
          { downloads: 0, day: '2026-12-02' },
        ],
      }),
    ).toEqual([
      { date: '2026-12-01', count: 230 },
      { date: '2026-12-02', count: 0 },
    ]);
  });

  test('npm: an error body is reported, not read as zero', () => {
    expect(() => parseNpmRange({ error: 'package @acme/nope not found' })).toThrow(/npm downloads/);
  });

  test('PyPI: only downloads that report an operating system, oldest first', () => {
    expect(pypiSystemUrl('Acme-CLI')).toBe('https://pypistats.org/api/packages/acme-cli/system?mirrors=false');
    expect(
      parsePypiSystem({
        data: [
          { category: 'Linux', date: '2026-12-02', downloads: 11 },
          { category: 'Darwin', date: '2026-12-02', downloads: 9 },
          { category: 'null', date: '2026-12-02', downloads: 400 },
          { category: 'Windows', date: '2026-12-01', downloads: 3 },
        ],
        package: 'acme-cli',
        type: 'system_downloads',
      }),
    ).toEqual([
      { date: '2026-12-01', count: 3 },
      { date: '2026-12-02', count: 20 },
    ]);
  });

  test('Docker Hub: the running pull total', () => {
    expect(dockerHubUrl('acme/cli')).toBe('https://hub.docker.com/v2/repositories/acme/cli/');
    expect(parseDockerHub({ name: 'cli', namespace: 'acme', pull_count: 3819, star_count: 0 })).toBe(3819);
    expect(() => parseDockerHub({ message: 'object not found' })).toThrow(/Docker Hub/);
  });

  test('GitHub: downloads of every asset on the page', () => {
    expect(githubReleasesUrl('acme/cli', 2)).toBe('https://api.github.com/repos/acme/cli/releases?per_page=100&page=2');
    expect(
      parseGithubReleases([
        { tag_name: 'v2', assets: [{ download_count: 10 }, { download_count: 5 }] },
        { tag_name: 'v1', assets: [] },
      ]),
    ).toEqual({ total: 15, releases: 2 });
  });
});

describe('collecting', () => {
  const fake =
    (responses: Record<string, unknown>): FetchJson =>
    async (url) => {
      if (!(url in responses)) throw new Error(`unexpected ${url}`);
      return responses[url];
    };

  test('daily platforms store one count per package and day', async () => {
    const fetchJson: FetchJson = async (url) => ({
      downloads: [{ day: '2026-12-06', downloads: url.includes('%40acme') ? 7 : 3 }],
    });
    const collected = await collectPlatform(npm, new Date('2026-12-07T23:50:00Z'), fetchJson);
    expect(collected.snapshots).toEqual([]);
    expect(collected.daily).toEqual([
      { date: '2026-12-06', count: 7, platform: 'npm', package: '@acme/cli' },
      { date: '2026-12-06', count: 3, platform: 'npm', package: 'acme-cli' },
    ]);
  });

  test('running-total platforms store a snapshot for the day', async () => {
    const collected = await collectPlatform(docker, new Date('2026-12-07T23:50:00Z'), fake({ [dockerHubUrl('acme/cli')]: { pull_count: 50 } }));
    expect(collected.snapshots).toEqual([{ date: '2026-12-07', platform: 'docker', package: 'acme/cli', total: 50 }]);
  });

  test('GitHub pages through releases and sends the token when there is one', async () => {
    const seen: (string | undefined)[] = [];
    const fetchJson: FetchJson = async (url, headers) => {
      seen.push(headers?.authorization);
      const page = Number(new URL(url).searchParams.get('page'));
      return page === 1 ? Array.from({ length: 100 }, () => ({ assets: [{ download_count: 1 }] })) : [{ assets: [{ download_count: 4 }] }];
    };
    const collected = await collectPlatform(github, new Date('2026-12-07T23:50:00Z'), fetchJson, { GITHUB_TOKEN: 'x' });
    expect(collected.snapshots[0].total).toBe(104);
    expect(seen).toEqual(['Bearer x', 'Bearer x']);
  });

  test('a snapshot taken shortly after midnight UTC closes the day before', () => {
    expect(snapshotDay(new Date('2026-12-08T23:50:00Z'))).toBe('2026-12-08');
    expect(snapshotDay(new Date('2026-12-09T00:40:00Z'))).toBe('2026-12-08');
    expect(snapshotDay(new Date('2026-12-09T03:00:00Z'))).toBe('2026-12-09');
  });

  test('a platform with no public data is never fetched', async () => {
    const collected = await collectPlatform(brew, new Date('2026-12-07T23:50:00Z'), fake({}));
    expect(collected).toEqual({ daily: [], snapshots: [] });
  });

  test('fresh numbers replace the same day, and older history is kept', () => {
    const stored: InstallsData = {
      daily: [
        { date: '2026-01-01', platform: 'pypi', package: 'acme-cli', count: 4 },
        { date: '2026-12-06', platform: 'pypi', package: 'acme-cli', count: 1 },
      ],
      snapshots: [{ date: '2026-12-07', platform: 'docker', package: 'acme/cli', total: 10 }],
    };
    const merged = mergeCollected(
      stored,
      {
        daily: [{ date: '2026-12-06', platform: 'pypi', package: 'acme-cli', count: 9 }],
        snapshots: [{ date: '2026-12-07', platform: 'docker', package: 'acme/cli', total: 12 }],
      },
      '2026-12-07T20:00:00Z',
    );
    expect(merged.updated).toBe('2026-12-07T20:00:00Z');
    expect(merged.daily.map((r) => [r.date, r.count])).toEqual([
      ['2026-01-01', 4],
      ['2026-12-06', 9],
    ]);
    expect(merged.snapshots.map((r) => r.total)).toEqual([12]);
  });
  test('a snapshot taken after midnight only fills a day that has none', () => {
    const late = { daily: [], snapshots: [{ date: '2026-12-08', platform: 'docker', package: 'acme/cli', total: 15 }] };
    const closed: InstallsData = { daily: [], snapshots: [{ date: '2026-12-08', platform: 'docker', package: 'acme/cli', total: 12 }] };
    expect(mergeCollected(closed, late, '2026-12-09T00:40:00Z').snapshots.map((r) => r.total)).toEqual([12]);
    expect(mergeCollected({ daily: [], snapshots: [] }, late, '2026-12-09T00:40:00Z').snapshots.map((r) => r.total)).toEqual([15]);
  });
});

describe('the installs file', () => {
  test('missing sections are empty, bad rows are explained', () => {
    expect(parseInstallsFile('{"daily":[]}')).toEqual({ daily: [], snapshots: [] });
    expect(() => parseInstallsFile('{"daily":[{"date":"2026-13-01","platform":"npm","package":"a","count":1}]}')).toThrow(/daily.0.date/);
    expect(() => parseInstallsFile('{"snapshots":[{"date":"2026-12-01","platform":"npm","package":"a","total":-1}]}')).toThrow(/total/);
  });

  test('reads data/installs.json, or null before the first run', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'installs-'));
    try {
      expect(await readInstallsFile(dir)).toBeNull();
      await mkdir(path.join(dir, 'data'));
      await writeFile(path.join(dir, 'data', 'installs.json'), JSON.stringify({ snapshots: [{ date: '2026-12-07', platform: 'docker', package: 'acme/cli', total: 3 }] }));
      expect((await readInstallsFile(dir))?.snapshots).toHaveLength(1);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('installs per platform', () => {
  const data: InstallsData = {
    daily: [
      // @acme/cli from Dec 1, its alias only from Dec 3: counting starts Dec 3.
      { date: '2026-12-01', platform: 'npm', package: '@acme/cli', count: 100 },
      { date: '2026-12-03', platform: 'npm', package: '@acme/cli', count: 10 },
      { date: '2026-12-03', platform: 'npm', package: 'acme-cli', count: 5 },
      { date: '2026-12-04', platform: 'npm', package: '@acme/cli', count: 20 },
      { date: '2026-12-04', platform: 'npm', package: 'acme-cli', count: 0 },
      // A package no longer in the config is ignored.
      { date: '2026-12-04', platform: 'npm', package: 'old-name', count: 999 },
    ],
    snapshots: [
      { date: '2026-12-02', platform: 'docker', package: 'acme/cli', total: 100 },
      { date: '2026-12-04', platform: 'docker', package: 'acme/cli', total: 130 },
      { date: '2026-12-05', platform: 'docker', package: 'acme/cli', total: 128 },
      { date: '2026-12-05', platform: 'download', package: 'acme/cli', total: 7 },
    ],
  };
  const series = platformSeries(config, data);
  const byId = Object.fromEntries(series.map((s) => [s.platform.id, s]));

  test('a snapshot gap goes to the later day, and a drop counts as 0', () => {
    expect(snapshotDeltas(data.snapshots.filter((s) => s.platform === 'docker'))).toEqual([
      { date: '2026-12-04', count: 30 },
      { date: '2026-12-05', count: 0 },
    ]);
  });

  test('each platform says whether it has numbers, and why not', () => {
    expect(series.map((s) => s.status)).toEqual(['ok', 'pending', 'ok', 'pending', 'none']);
    expect(byId.npm.since).toBe('2026-12-03');
    expect(byId.npm.rows).toEqual([
      { date: '2026-12-03', count: 15 },
      { date: '2026-12-04', count: 20 },
    ]);
    expect(byId.pypi.note).toBe('Not collected yet');
    expect(byId.download.note).toMatch(/second daily snapshot/);
    expect(byId.brew.note).toBe('Custom tap');
  });

  test('colors follow config order and skip platforms without public data', () => {
    expect(series.map((s) => s.colorIndex)).toEqual([0, 1, 2, 3, null]);
  });

  test('platforms without numbers are null, never 0, and left out of the shares', () => {
    const totals = platformTotals(series, { from: '2026-12-01', to: '2026-12-05' });
    expect(totals.map((t) => t.value)).toEqual([35, null, 30, null, null]);
    expect(totals[0].share).toBeCloseTo(35 / 65);
    expect(totals[1].share).toBeNull();
    expect(totals.map((t) => t.partial)).toEqual([true, false, true, false, false]);
    expect(totalInstalls(totals)).toBe(65);
  });

  test('a range that ends before a platform starts has no number for it', () => {
    expect(platformTotals(series, { from: '2026-11-01', to: '2026-12-02' })[0].value).toBeNull();
  });

  test('the change is only given when every platform covers the period before', () => {
    expect(previousTotal(series, { from: '2026-12-04', to: '2026-12-05' })).toBeUndefined();
    const npmOnly = platformSeries({ platforms: [npm] }, data);
    expect(previousTotal(npmOnly, { from: '2026-12-05', to: '2026-12-06' })).toBe(35);
  });

  test('chart buckets leave out a platform before its numbers start', () => {
    const days = installBuckets(series, { from: '2026-12-02', to: '2026-12-04' }, 'day');
    expect(days.map((b) => b.values)).toEqual([{}, { npm: 15 }, { npm: 20, docker: 30 }]);
    const weeks = installBuckets(series, { from: '2026-11-30', to: '2026-12-06' }, 'week');
    expect(weeks).toHaveLength(1);
    expect(weeks[0].values).toEqual({ npm: 35, docker: 30 });
    expect(weeks[0].period).toBe('Week of Nov 30, 2026');
  });

  test('"all time" starts on the first day any platform has numbers', () => {
    expect(installsRange('all', '2026-12-07', series)).toEqual({ from: '2026-12-03', to: '2026-12-07' });
    expect(installsRange('30d', '2026-12-07', series).from).toBe('2026-11-08');
  });
});

describe('launch', () => {
  const daily = (date: string, count: number) => ({ date, platform: 'npm', package: '@acme/cli', count });
  const launchConfig: InstallsConfig = { launch: '2026-12-09', platforms: [{ ...npm, source: { type: 'npm', packages: ['@acme/cli'] } }, docker, brew] };
  const before: InstallsData = {
    daily: [daily('2026-11-07', 500), daily('2026-12-07', 40), daily('2026-12-08', 20)],
    snapshots: [
      { date: '2026-12-07', platform: 'docker', package: 'acme/cli', total: 100 },
      { date: '2026-12-08', platform: 'docker', package: 'acme/cli', total: 106 },
    ],
  };

  test('before launch nothing counts, and the days before set the baseline', () => {
    const series = platformSeries(launchConfig, before);
    expect(series.map((s) => s.status)).toEqual(['pending', 'pending', 'none']);
    expect(series[0].note).toBe('No numbers since launch yet');
    // 60 over the 30 days before launch; Nov 7 is older than that.
    expect(series[0].baseline).toBe(60 / BASELINE_DAYS);
    // Docker covers one day before launch: Dec 8, 6 pulls.
    expect(series[1].baseline).toBe(6);
    expect(isPrelaunch(launchConfig, '2026-12-08')).toBe(true);
    expect(isPrelaunch(launchConfig, '2026-12-09')).toBe(false);
    expect(isPrelaunch(config, '2026-12-08')).toBe(false);
  });

  test('from launch day on, only days from launch count', () => {
    const after: InstallsData = {
      daily: [...before.daily, daily('2026-12-09', 70), daily('2026-12-10', 30)],
      snapshots: [...before.snapshots, { date: '2026-12-09', platform: 'docker', package: 'acme/cli', total: 150 }],
    };
    const series = platformSeries(launchConfig, after);
    expect(series[0]).toMatchObject({ status: 'ok', since: '2026-12-09', rows: [{ date: '2026-12-09', count: 70 }, { date: '2026-12-10', count: 30 }] });
    expect(series[1]).toMatchObject({ status: 'ok', since: '2026-12-09', rows: [{ date: '2026-12-09', count: 44 }] });
    const range = installsRange('90d', '2026-12-10', series, launchConfig.launch);
    expect(range).toEqual({ from: '2026-12-09', to: '2026-12-10' });
    expect(totalInstalls(platformTotals(series, range))).toBe(144);
    expect(previousTotal(series, range)).toBeUndefined();
  });

  test('no baseline without days collected before launch', () => {
    expect(prelaunchBaseline([{ date: '2026-12-09', count: 5 }], '2026-12-09', '2026-12-09')).toBeUndefined();
  });

  test('the baseline starts at the first download, not before the package existed', () => {
    const rows = [
      { date: '2026-12-01', count: 0 },
      { date: '2026-12-05', count: 0 },
      { date: '2026-12-06', count: 30 },
      { date: '2026-12-08', count: 15 },
    ];
    // Dec 6 to Dec 8: three days, 45 downloads.
    expect(prelaunchBaseline(rows, '2026-12-01', '2026-12-09')).toBe(15);
    expect(prelaunchBaseline([{ date: '2026-12-01', count: 0 }], '2026-12-01', '2026-12-09')).toBeUndefined();
  });

  test('the launch date must be a real day', () => {
    expect(() => parseConfig({ org: { name: 'Acme' }, installs: { launch: '2026-12-32', platforms: [npm] } })).toThrow(/installs.launch/);
  });
});

describe('installs view', () => {
  test('unknown values take the defaults, and defaults stay out of the URL', () => {
    const view = parseInstallsView({ range: 'forever', interval: 'week' });
    expect(view).toEqual({ range: '90d', interval: 'week' });
    expect(installsViewHref(view, { interval: 'day' })).toBe('/installs');
    expect(installsViewHref(view, { range: '30d' })).toBe('/installs?range=30d&interval=week');
  });
});

describe('sample installs', () => {
  test('a year for every platform with public data, stable between calls', () => {
    const data = sampleInstalls(config, '2026-12-07');
    expect(new Set(data.daily.map((r) => r.platform))).toEqual(new Set(['npm', 'pypi']));
    expect(new Set(data.snapshots.map((r) => r.platform))).toEqual(new Set(['docker', 'download']));
    expect(data.daily.at(-1)?.date).toBe('2026-12-07');
    expect(sampleInstalls(config, '2026-12-07')).toEqual(data);
    const series = platformSeries(config, data);
    expect(series.map((s) => s.status)).toEqual(['ok', 'ok', 'ok', 'ok', 'none']);
  });
});

describe('installs config', () => {
  const base = { org: { name: 'Acme' } };

  test('accepts each source type', () => {
    const parsed = parseConfig({ ...base, installs: { guide: 'https://example.com/install', platforms: config.platforms } });
    expect(parsed.installs?.platforms).toHaveLength(5);
  });

  test('explains bad platforms', () => {
    const bad = (installs: unknown) => {
      try {
        parseConfig({ ...base, installs });
        return [];
      } catch (error) {
        return (error as { problems: string[] }).problems;
      }
    };
    expect(bad({ platforms: [] })).toEqual(['installs.platforms: must list at least one platform']);
    expect(bad({ platforms: [npm, npm] })).toEqual(['installs.platforms: must not repeat a platform id']);
    expect(bad({ platforms: [{ ...docker, source: { type: 'docker-hub', packages: ['cli'] } }] })[0]).toMatch(/owner\/name/);
    expect(bad({ platforms: [{ ...npm, id: 'Not OK' }] })[0]).toMatch(/lowercase letters/);
    expect(bad({ platforms: [{ ...npm, source: { type: 'npm', packages: [] } }] })[0]).toMatch(/at least one/);
  });
});
