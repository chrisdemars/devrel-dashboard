import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { blobKey, blobRequest, readDataBlob } from '../src/lib/data/blobs';
import { getActivations } from '../src/lib/activations';
import { getInstalls } from '../src/lib/installs';

const config = { platforms: [] };
const context = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64');
const EDGE = { edgeURL: 'https://edge.example.com', siteID: 'site-1', token: 'edge-token' };

/** A fake Blobs edge: answers from `blobs`, 404 for anything else. */
const blobs = new Map<string, string>();
const edgeFetch = vi.fn(async (url: string) => {
  const key = decodeURIComponent(url.split('/').pop() ?? '');
  const text = blobs.get(key);
  return text === undefined ? new Response('not found', { status: 404 }) : new Response(text);
});

describe('DATA_MODE=netlify', () => {
  beforeEach(() => {
    vi.stubEnv('DATA_MODE', 'netlify');
    vi.stubEnv('NETLIFY_SITE_ID', '');
    vi.stubEnv('NETLIFY_AUTH_TOKEN', '');
    vi.stubEnv('NETLIFY_BLOBS_CONTEXT', context(EDGE));
    vi.stubGlobal('fetch', edgeFetch);
    blobs.clear();
    edgeFetch.mockClear();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  test('keys are file names without the data folder', () => {
    expect(blobKey('data/installs.json')).toBe('installs.json');
    expect(blobKey('data\\activations.json')).toBe('activations.json');
  });

  test("on Netlify, reads through the site's edge access", () => {
    expect(blobRequest('installs.json')).toEqual({
      url: 'https://edge.example.com/site-1/site:devrel-data/installs.json',
      headers: { authorization: 'Bearer edge-token' },
      signed: false,
    });
  });

  test('elsewhere, reads through the API with the site ID and token', () => {
    vi.stubEnv('NETLIFY_SITE_ID', 'site-2');
    vi.stubEnv('NETLIFY_AUTH_TOKEN', 'api-token');
    expect(blobRequest('installs.json')).toEqual({
      url: 'https://api.netlify.com/api/v1/blobs/site-2/site:devrel-data/installs.json',
      headers: { authorization: 'Bearer api-token', accept: 'application/json;type=signed-url' },
      signed: true,
    });
  });

  test('follows the signed URL the API returns', async () => {
    vi.stubEnv('NETLIFY_SITE_ID', 'site-2');
    vi.stubEnv('NETLIFY_AUTH_TOKEN', 'api-token');
    const apiFetch = vi.fn(async (url: string) =>
      url.startsWith('https://api.netlify.com/')
        ? Response.json({ url: 'https://signed.example.com/installs.json' })
        : new Response('{"snapshots":[]}'),
    );
    vi.stubGlobal('fetch', apiFetch);
    expect(await readDataBlob('data/installs.json')).toBe('{"snapshots":[]}');
    expect(apiFetch).toHaveBeenLastCalledWith('https://signed.example.com/installs.json', expect.anything());
  });

  test('says what is missing when there is no way to reach Blobs', async () => {
    vi.stubEnv('NETLIFY_BLOBS_CONTEXT', '');
    await expect(readDataBlob('data/installs.json')).rejects.toThrow(/NETLIFY_SITE_ID and NETLIFY_AUTH_TOKEN/);
  });

  test("uses fetch from before Next.js patched it, outside Next's data cache", async () => {
    const patched = Object.assign(vi.fn(), { _nextOriginalFetch: edgeFetch });
    vi.stubGlobal('fetch', patched);
    await readDataBlob('data/installs.json');
    expect(patched).not.toHaveBeenCalled();
    expect(edgeFetch).toHaveBeenCalledWith(
      'https://edge.example.com/site-1/site:devrel-data/installs.json',
      expect.objectContaining({ cache: 'no-store', next: { internal: true }, signal: expect.any(AbortSignal) }),
    );
  });

  test('an error answer is an error, not empty data', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('denied', { status: 401 })));
    await expect(readDataBlob('data/installs.json')).rejects.toThrow(/answered 401/);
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
    blobs.set('activations.json', JSON.stringify({ updated: '2026-12-09T23:50:00Z', rows: [] }));
    expect(await getActivations()).toEqual({ status: 'none', updated: '2026-12-09T23:50:00Z' });
    blobs.set('activations.json', JSON.stringify({ rows: [{ date: '2026-12-09', source: 'LinkedIn', medium: 'social', count: 3 }] }));
    expect((await getActivations()).status).toBe('ok');
  });

  test('a broken file is an error, not empty data', async () => {
    blobs.set('installs.json', JSON.stringify({ daily: [{ date: 'yesterday' }] }));
    await expect(getInstalls(config as never)).rejects.toThrow(/not valid/);
  });
});
