// Collected data in Netlify Blobs, for DATA_MODE=netlify: the same JSON files
// that DATA_MODE=local reads from data/, stored under their file names
// (installs.json, activations.json). `npm run upload:data` puts them there.
//
// On Netlify the site finds its own store. Anywhere else (a CI job, your
// machine) set NETLIFY_SITE_ID and NETLIFY_AUTH_TOKEN.
//
// Pages read with plain HTTP requests, not the @netlify/blobs client: inside
// a Next.js page render on Netlify that client hangs until the function times
// out. The upload script, which runs in plain Node.js, uses the client.

import { getStore, type Store } from '@netlify/blobs';

export const DATA_STORE = 'devrel-data';

/** How long a read may take before the page shows an error instead. */
export const READ_TIMEOUT_MS = 10_000;

/** The store that holds the collected data, for writing (scripts only). */
export function dataStore(): Store {
  const siteID = process.env.NETLIFY_SITE_ID?.trim();
  const token = process.env.NETLIFY_AUTH_TOKEN?.trim();
  return siteID && token ? getStore({ name: DATA_STORE, siteID, token }) : getStore(DATA_STORE);
}

/** The key for a file: its name without the data/ folder. */
export function blobKey(file: string): string {
  return file.split(/[\\/]/).pop() ?? file;
}

/** What Netlify gives a running site to reach its own stores. */
interface BlobsContext {
  edgeURL?: string;
  siteID?: string;
  token?: string;
}

/** The site's Blobs access on Netlify, or null elsewhere. */
export function blobsContext(): BlobsContext | null {
  const raw = process.env.NETLIFY_BLOBS_CONTEXT ?? (globalThis as { netlifyBlobsContext?: unknown }).netlifyBlobsContext;
  if (typeof raw !== 'string' || !raw) return null;
  try {
    return JSON.parse(Buffer.from(raw, 'base64').toString('utf8')) as BlobsContext;
  } catch {
    return null;
  }
}

type NextPatchedFetch = typeof fetch & { _nextOriginalFetch?: typeof fetch };

/** fetch without Next.js's patch and data cache, with a time limit. */
function plainFetch(url: string, headers: Record<string, string> = {}): Promise<Response> {
  const current = globalThis.fetch as NextPatchedFetch;
  const original = current._nextOriginalFetch ?? current;
  return original(url, {
    headers,
    cache: 'no-store',
    signal: AbortSignal.timeout(READ_TIMEOUT_MS),
    next: { internal: true },
  } as RequestInit);
}

/** The request for a key: through the site's edge access on Netlify, or the API with a token elsewhere. */
export function blobRequest(key: string): { url: string; headers: Record<string, string>; signed: boolean } {
  const path = `site:${DATA_STORE}/${encodeURIComponent(key)}`;
  const siteID = process.env.NETLIFY_SITE_ID?.trim();
  const token = process.env.NETLIFY_AUTH_TOKEN?.trim();
  if (siteID && token) {
    return {
      url: `https://api.netlify.com/api/v1/blobs/${encodeURIComponent(siteID)}/${path}`,
      headers: { authorization: `Bearer ${token}`, accept: 'application/json;type=signed-url' },
      signed: true,
    };
  }
  const context = blobsContext();
  if (!context?.edgeURL || !context.siteID || !context.token) {
    throw new Error('DATA_MODE=netlify needs Netlify Blobs: run on Netlify, or set NETLIFY_SITE_ID and NETLIFY_AUTH_TOKEN.');
  }
  return {
    url: new URL(`/${encodeURIComponent(context.siteID)}/${path}`, context.edgeURL).toString(),
    headers: { authorization: `Bearer ${context.token}` },
    signed: false,
  };
}

/** A collected file's text, or null when it has not been uploaded yet. */
export async function readDataBlob(file: string): Promise<string | null> {
  const key = blobKey(file);
  const request = blobRequest(key);
  let res = await plainFetch(request.url, request.headers);
  if (request.signed && res.ok) {
    const { url } = (await res.json()) as { url: string };
    res = await plainFetch(url);
  }
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Netlify Blobs answered ${res.status} when reading ${key} from the "${DATA_STORE}" store.`);
  return res.text();
}
