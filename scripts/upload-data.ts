// Uploads the collected files in data/ (installs.json, activations.json, visits.json) to
// the site's Netlify Blobs store, where DATA_MODE=netlify reads them. New
// numbers then show on the next page load, with no new deploy.
//
//   npm run upload:data
//
// Needs NETLIFY_SITE_ID (Project configuration > General > Project details)
// and NETLIFY_AUTH_TOKEN (User settings > Applications > Personal access
// tokens), in .env or the environment. Each file is checked before it is
// uploaded, so a broken file never replaces good data. A file that does not
// exist is skipped.

import { readFile } from 'node:fs/promises';
import { parseActivationsFile, ACTIVATIONS_FILE, VISITS_FILE } from '../src/lib/activations/local';
import { blobKey, dataStore, DATA_STORE } from '../src/lib/data/blobs';
import { INSTALLS_FILE, parseInstallsFile } from '../src/lib/installs/local';

const FILES: { file: string; check: (text: string) => unknown }[] = [
  { file: INSTALLS_FILE, check: parseInstallsFile },
  { file: ACTIVATIONS_FILE, check: (text) => parseActivationsFile(text) },
  { file: VISITS_FILE, check: (text) => parseActivationsFile(text, VISITS_FILE) },
];

function fail(message: string): never {
  console.error(`upload:data: ${message}`);
  process.exit(1);
}

async function main() {
  for (const name of ['NETLIFY_SITE_ID', 'NETLIFY_AUTH_TOKEN']) {
    if (!process.env[name]?.trim()) fail(`set ${name} in .env or the environment.`);
  }
  const store = dataStore();
  let uploaded = 0;
  for (const { file, check } of FILES) {
    let text: string;
    try {
      text = await readFile(file, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        console.log(`${file}: not collected yet, skipped.`);
        continue;
      }
      throw error;
    }
    check(text);
    await store.set(blobKey(file), text);
    console.log(`${file}: uploaded to the "${DATA_STORE}" store.`);
    uploaded++;
  }
  if (uploaded === 0) fail('nothing to upload: data/ has no collected files.');
}

main().catch((error: unknown) => fail(error instanceof Error ? error.message : String(error)));
