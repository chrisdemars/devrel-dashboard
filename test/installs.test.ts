import { describe, expect, it } from 'vitest';
import { installDomainPattern, packageManagerOf, packageManagerLabel } from '@/lib/installs';
import { installPoints } from '@/lib/sources/ga4';

describe('packageManagerOf', () => {
  it('reads the package manager from an outbound click', () => {
    expect(packageManagerOf('click', 'www.npmjs.com')).toBe('npm');
    expect(packageManagerOf('click', 'formulae.brew.sh')).toBe('homebrew');
    expect(packageManagerOf('click', 'github.com')).toBe('github');
    expect(packageManagerOf('click', 'pypi.org')).toBe('pypi');
    expect(packageManagerOf('click', 'hub.docker.com')).toBe('docker');
  });

  it('ignores clicks to anywhere else, and look-alike domains', () => {
    expect(packageManagerOf('click', 'linkedin.com')).toBeUndefined();
    expect(packageManagerOf('click', 'notnpmjs.com')).toBeUndefined();
    expect(packageManagerOf('scroll', 'npmjs.com')).toBeUndefined();
  });

  it('counts downloads from the site and the site’s own install events', () => {
    expect(packageManagerOf('file_download', 'example.com')).toBe('download');
    expect(packageManagerOf('file_download', 'github.com')).toBe('github');
    expect(packageManagerOf('install_click', '(not set)', ['install_click'])).toBe('install_button');
    expect(packageManagerOf('install_click', '(not set)')).toBeUndefined();
  });

  it('names each one', () => {
    expect(packageManagerLabel('docker')).toBe('Docker Hub');
    expect(packageManagerLabel('other')).toBe('other');
  });

  it('gives GA4 one expression for every registry domain', () => {
    const pattern = new RegExp(installDomainPattern());
    expect(pattern.test('www.npmjs.com')).toBe(true);
    expect(pattern.test('formulae.brew.sh')).toBe(true);
    expect(pattern.test('notnpmjs.com')).toBe(false);
  });
});

describe('installPoints', () => {
  it('turns the GA4 install report into daily install clicks by activity, channel and package manager', () => {
    const row = (eventName: string, linkDomain: string, eventCount: number, sessionCampaignName = 'kubecon-2026') => ({
      date: '20261231',
      sessionCampaignName,
      sessionSource: 'linkedin',
      landingPage: '/cli',
      eventName,
      linkDomain,
      eventCount,
    });
    expect(
      installPoints([
        row('click', 'www.npmjs.com', 5),
        row('click', 'npmjs.com', 2),
        row('click', 'linkedin.com', 9),
        row('install_click', '(not set)', 3, '(not set)'),
        row('click', 'github.com', 0),
      ], ['install_click']),
    ).toEqual([
      { date: '2026-12-31', metric: 'install_clicks', value: 7, dimensions: { campaign: 'kubecon-2026', channel: 'linkedin', package_manager: 'npm' } },
      { date: '2026-12-31', metric: 'install_clicks', value: 3, dimensions: { campaign: '/cli', channel: 'linkedin', package_manager: 'install_button' } },
    ]);
  });
});
