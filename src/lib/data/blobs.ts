// Collected data in Netlify Blobs, for DATA_MODE=netlify: the same JSON files
// that DATA_MODE=local reads from data/, stored under their file names
// (installs.json, activations.json). `npm run upload:data` puts them there.
//
// On Netlify the site finds its own store. Anywhere else (a CI job, your
// machine) set NETLIFY_SITE_ID and NETLIFY_AUTH_TOKEN.

import { getStore, type Store } from '@netlify/blobs';

export const DATA_STORE = 'devrel-data';

/** The store that holds the collected data. */
export function dataStore(): Store {
  const siteID = process.env.NETLIFY_SITE_ID?.trim();
  const token = process.env.NETLIFY_AUTH_TOKEN?.trim();
  return siteID && token ? getStore({ name: DATA_STORE, siteID, token }) : getStore(DATA_STORE);
}

/** A collected file's text, or null when it has not been uploaded yet. */
export async function readDataBlob(file: string): Promise<string | null> {
  return dataStore().get(blobKey(file), { type: 'text' });
}

/** The key for a file: its name without the data/ folder. */
export function blobKey(file: string): string {
  return file.split(/[\\/]/).pop() ?? file;
}
