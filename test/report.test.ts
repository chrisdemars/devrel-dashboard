import { describe, expect, test } from 'vitest';
import type { ActivationRow } from '../src/lib/activations/types';
import { parseConfig } from '../src/lib/config/schema';
import { buildReport, installsContext, shortUrl } from '../src/lib/report/build';
import { availablePeriods, launchWeek, latestPeriodNumber, periodSlug, periodTitle, previousPeriod, reportPeriod } from '../src/lib/report/period';

const LAUNCH = '2026-12-09';

describe('report periods', () => {
  test('period 1 runs until 30 days after launch, then the latest finished one is chosen', () => {
    expect(latestPeriodNumber(LAUNCH, '2026-12-20')).toBe(1);
    expect(latestPeriodNumber(LAUNCH, '2027-01-08')).toBe(1);
    expect(latestPeriodNumber(LAUNCH, '2027-02-07')).toBe(2);
    expect(latestPeriodNumber(LAUNCH, '2026-12-01')).toBe(1);
  });

  test('periods are 30 days counted from launch, and a running one ends yesterday', () => {
    expect(reportPeriod(LAUNCH, '2027-01-08')).toEqual({
      number: 1,
      from: '2026-12-09',
      to: '2027-01-07',
      end: '2027-01-07',
      complete: true,
      started: true,
    });
    expect(reportPeriod(LAUNCH, '2026-12-20')).toMatchObject({ number: 1, to: '2026-12-19', end: '2027-01-07', complete: false });
    expect(reportPeriod(LAUNCH, '2027-02-07', '2')).toMatchObject({ number: 2, from: '2027-01-08', to: '2027-02-06', complete: true });
  });

  test('before launch, period 1 has not started', () => {
    expect(reportPeriod(LAUNCH, '2026-12-08')).toMatchObject({ number: 1, started: false, complete: false });
  });

  test('a period that has not started is clamped to the running one; junk means the latest', () => {
    expect(reportPeriod(LAUNCH, '2027-01-20', '9').number).toBe(2);
    expect(reportPeriod(LAUNCH, '2027-01-20', 'abc').number).toBe(1);
    expect(reportPeriod(LAUNCH, '2027-01-20', '0').number).toBe(1);
    expect(availablePeriods(LAUNCH, '2027-01-20')).toEqual([1, 2]);
    expect(availablePeriods(undefined, '2027-01-20')).toEqual([]);
  });

  test('without a launch date the report covers the 30 days to yesterday', () => {
    expect(reportPeriod(undefined, '2026-12-08')).toEqual({
      number: null,
      from: '2026-11-08',
      to: '2026-12-07',
      end: '2026-12-07',
      complete: true,
      started: true,
    });
  });

  test('comparisons, launch week and labels', () => {
    const one = reportPeriod(LAUNCH, '2027-01-08');
    expect(previousPeriod(one)).toEqual({ from: '2026-11-09', to: '2026-12-08' });
    expect(launchWeek(one)).toEqual({ from: '2026-12-09', to: '2026-12-15' });
    expect(launchWeek(reportPeriod(LAUNCH, '2026-12-12'))).toEqual({ from: '2026-12-09', to: '2026-12-11' });
    expect(launchWeek(reportPeriod(LAUNCH, '2027-02-07', 2))).toBeNull();
    expect(periodTitle(one)).toBe('Launch period: Dec 9, 2026 – Jan 7, 2027');
    expect(periodTitle(reportPeriod(LAUNCH, '2027-02-07', 2))).toBe('Period 2: Jan 8, 2027 – Feb 6, 2027');
    expect(periodSlug(one)).toBe('2026-12-09_2027-01-07');
  });
});

describe('report numbers', () => {
  const config = parseConfig({
    org: { name: 'Acme' },
    activations: { destination: 'https://example.com/cli/', campaign: 'launch', marker: { key: 'team', value: 'dr' } },
    installs: {
      launch: LAUNCH,
      platforms: [
        { id: 'npm', label: 'npm', source: { type: 'npm', packages: ['acme-cli'] } },
        { id: 'brew', label: 'Homebrew', source: { type: 'none', reason: 'Custom tap' } },
      ],
    },
  });
  const row = (date: string, source: string, count: number): ActivationRow => ({ date, source, medium: 'social', count });
  const rows: ActivationRow[] = [
    row('2026-11-09', 'linkedin', 40), // the 30 days before launch
    row('2026-12-09', 'linkedin', 50), // launch week
    row('2026-12-10', 'x', 30), // launch week
    row('2026-12-20', 'linkedin', 20),
    row('2027-01-10', 'linkedin', 25), // period 2
  ];
  const daily = (date: string, count: number) => ({ date, platform: 'npm', package: 'acme-cli', count });
  const installs = { status: 'ok' as const, data: { daily: [daily('2026-12-01', 100), daily('2026-12-09', 7), daily('2026-12-10', 5)], snapshots: [] } };

  test('the launch period: total, change on the 30 days before launch, top source and launch week', () => {
    const report = buildReport({ config, period: reportPeriod(LAUNCH, '2027-01-08'), activations: { status: 'ok', rows }, installs });
    expect(report.destination).toBe('example.com/cli');
    const a = report.activations;
    if (a.status !== 'ok') throw new Error('expected activations');
    expect(a.total).toBe(100);
    expect(a.previous).toBe(40);
    expect(a.change?.text).toBe('+150%');
    expect(a.sources[0]).toMatchObject({ label: 'linkedin', value: 70 });
    expect(a.launchWeek).toEqual({ total: 80, share: 0.8, days: 7 });
    expect(a.launchPeriod).toBeUndefined();
    expect(a.days).toHaveLength(30);
    expect(report.summary).toEqual([
      'DevRel links brought 100 visits to example.com/cli, +150% on the 30 days before launch.',
      'linkedin drove the most: 70 visits, 70% of the total.',
      'Launch week alone brought 80, 80% of the period.',
    ]);
  });

  test('later periods compare with the period before and with the launch period', () => {
    const report = buildReport({ config, period: reportPeriod(LAUNCH, '2027-02-07', 2), activations: { status: 'ok', rows }, installs });
    const a = report.activations;
    if (a.status !== 'ok') throw new Error('expected activations');
    expect(a).toMatchObject({ total: 25, previous: 100, launchPeriod: 100 });
    expect(a.change?.text).toBe('−75%');
    expect(report.summary.at(-1)).toBe("That is 25% of the launch period's 100.");
  });

  test('no change when the data does not reach back to the period before', () => {
    const recent = rows.filter((r) => r.date >= '2026-12-01');
    const report = buildReport({ config, period: reportPeriod(LAUNCH, '2027-01-08'), activations: { status: 'ok', rows: recent }, installs });
    if (report.activations.status !== 'ok') throw new Error('expected activations');
    expect(report.activations.previous).toBeNull();
    expect(report.activations.change).toBeUndefined();
    expect(report.summary[0]).toBe('DevRel links brought 100 visits to example.com/cli.');
  });

  test('installs are context only, counted from launch, with no number for platforms without data', () => {
    const report = buildReport({ config, period: reportPeriod(LAUNCH, '2027-01-08'), activations: { status: 'ok', rows }, installs });
    expect(report.installs).toMatchObject({ status: 'ok', total: 12, counted: 1 });
    if (report.installs.status !== 'ok') throw new Error('expected installs');
    expect(report.installs.platforms.map((p) => [p.label, p.value, p.note])).toEqual([
      ['npm', 12, undefined],
      ['Homebrew', null, 'Custom tap'],
    ]);
    expect(report.context).toBe(
      'For context, the CLI was downloaded 12 times on the platforms with public numbers. All installs, not attributed to DevRel.',
    );
    expect(report.summary.join(' ')).not.toMatch(/downloaded/);
  });

  test('missing data is explained, never shown as 0', () => {
    const report = buildReport({ config, period: reportPeriod(LAUNCH, '2027-01-08'), activations: { status: 'empty' }, installs: null });
    expect(report.activations).toEqual({ status: 'missing', reason: 'Not connected yet: no activations have been collected from Google Analytics.' });
    expect(report.summary).toEqual(['DevRel attribution activations: Not connected yet: no activations have been collected from Google Analytics.']);
    expect(report.installs.status).toBe('missing');
    expect(installsContext(report.installs)).toBeNull();
  });

  test('collected with nothing matched yet is a real zero, not "not connected"', () => {
    const report = buildReport({ config, period: reportPeriod(LAUNCH, '2026-12-10'), activations: { status: 'none', updated: '2026-12-09T23:50:00Z' }, installs: null });
    expect(report.activations.status).toBe('ok');
    if (report.activations.status === 'ok') expect(report.activations.total).toBe(0);
    expect(report.summary[0]).toBe('DevRel links brought 0 visits to example.com/cli so far.');
    expect(report.summary.join(' ')).not.toMatch(/Not connected/);
  });

  test('before launch nothing is counted', () => {
    const report = buildReport({ config, period: reportPeriod(LAUNCH, '2026-12-08'), activations: { status: 'ok', rows }, installs });
    expect(report.activations).toEqual({ status: 'missing', reason: 'This period has not started yet.' });
    if (report.installs.status !== 'ok') throw new Error('expected installs');
    expect(report.installs.platforms.every((p) => p.value === null)).toBe(true);
  });

  test('short URLs drop the scheme and trailing slash', () => {
    expect(shortUrl('https://example.com/')).toBe('example.com');
    expect(shortUrl('https://example.com/cli/')).toBe('example.com/cli');
  });
});
