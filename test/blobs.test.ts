import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const blobs = new Map<string, string>();
const getStore = vi.fn(() => ({ get: async (key: string) => blobs.get(key) ?? null }));
vi.mock('@netlify/blobs', () => ({ getStore }));

const { blobKey, readDataBlob } = await import('../src/lib/data/blobs');
const { getInstalls } = await import('../src/lib/installs');
const { getActivations } = await import('../src/lib/activations');

const config = { platforms: [] };

describe('DATA_MODE=netlify', () => {
  beforeEach(() => {
    vi.stubEnv('DATA_MODE', 'netlify');
    blobs.clear();
    getStore.mockClear();
  });
  afterEach(() => vi.unstubAllEnvs());

  test('keys are file names without the data folder', () => {
    expect(blobKey('data/installs.json')).toBe('installs.json');
    expect(blobKey('data\\activations.json')).toBe('activations.json');
  });

  test('uses the site credentials outside Netlify, and the site context on it', async () => {
    vi.stubEnv('NETLIFY_SITE_ID', 'site');
    vi.stubEnv('NETLIFY_AUTH_TOKEN', 'token');
    await readDataBlob('data/installs.json');
    expect(getStore).toHaveBeenLastCalledWith({ name: 'devrel-data', siteID: 'site', token: 'token' });
    vi.stubEnv('NETLIFY_AUTH_TOKEN', '');
    await readDataBlob('data/installs.json');
    expect(getStore).toHaveBeenLastCalledWith('devrel-data');
  });

  test('reads installs from the store', async () => {
    expect(await getInstalls(config as never)).toEqual({ status: 'empty' });
    blobs.set('installs.json', JSON.stringify({ snapshots: [{ date: '2026-12-09', platform: 'docker', package: 'acme/cli', total: 10 }] }));
    const result = await getInstalls(config as never);
    expect(result.status).toBe('ok');
    if (result.status === 'ok') expect(result.data.snapshots).toHaveLength(1);
  });

  test('reads activations from the store', async () => {
    expect(await getActivations()).toEqual({ status: 'empty' });
    blobs.set('activations.json', JSON.stringify({ rows: [{ date: '2026-12-09', source: 'LinkedIn', medium: 'social', count: 3 }] }));
    const result = await getActivations();
    expect(result.status).toBe('ok');
  });

  test('a broken file is an error, not empty data', async () => {
    blobs.set('installs.json', JSON.stringify({ daily: [{ date: 'yesterday' }] }));
    await expect(getInstalls(config as never)).rejects.toThrow(/not valid/);
  });
});
