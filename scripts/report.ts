// Downloads the DevRel impact report: a PDF and slide-ready PNGs.
//
//   npm run report                  the latest finished 30-day period
//   npm run report -- --period 2    a given period (1 is the launch period)
//   npm run report -- --no-build    reuse the last production build
//
// Builds the app, starts it on a free port, and opens the report in your
// installed Google Chrome to print the PDF and capture each slide at
// 1920×1080. Nothing is uploaded or sent. Files go to reports/<from>_<to>/
// (gitignored). Uses DATA_MODE from .env, like the dashboard.

import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'node:net';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright-core';
import config from '../src/lib/config';
import { today } from '../src/lib/dates';
import { periodSlug, periodTitle, reportPeriod } from '../src/lib/report/period';

/** Slide size in CSS pixels; captured at 2× for 1920×1080. Keep in step with src/components/report/report-slides.tsx. */
const SLIDE_WIDTH = 960;
const SLIDE_HEIGHT = 540;

/** US Letter, less the 14mm side margins set in globals.css, at 96 dpi. */
const PRINT_WIDTH = 710;
const SERVER_TIMEOUT_MS = 90_000;

function fail(message: string): never {
  console.error(`report: ${message}`);
  process.exit(1);
}

function option(name: string): string | undefined {
  const at = process.argv.indexOf(name);
  return at === -1 ? undefined : process.argv[at + 1];
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() => (address && typeof address === 'object' ? resolve(address.port) : reject(new Error('no port'))));
    });
  });
}

async function waitForServer(url: string, server: ChildProcess): Promise<void> {
  const deadline = Date.now() + SERVER_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) fail('the app stopped while starting. Run npm run build to see why.');
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // Not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  fail(`the app did not answer at ${url} within ${SERVER_TIMEOUT_MS / 1000} seconds.`);
}

/** Waits until every chart has drawn and the fonts have loaded. */
async function settle(page: Page): Promise<void> {
  await page.waitForFunction(() => [...document.querySelectorAll('[role="img"]')].every((chart) => chart.querySelector('svg')));
  await page.evaluate(() => document.fonts.ready);
}

async function main() {
  const requested = option('--period');
  if (requested !== undefined && !/^[1-9]\d*$/.test(requested)) fail('--period needs a period number, e.g. --period 2');
  const period = reportPeriod(config.installs?.launch, today(), requested);
  const query = period.number === null ? '' : `?period=${period.number}`;

  if (!process.argv.includes('--no-build')) {
    console.log('report: building the app…');
    const build = spawnSync('npx', ['next', 'build'], { stdio: 'inherit', env: process.env });
    if (build.status !== 0) fail('the build failed.');
  }

  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  // Its own process group, so stopping it also stops the next server npx starts.
  const server = spawn('npx', ['next', 'start', '-p', String(port), '-H', '127.0.0.1'], { stdio: 'ignore', env: process.env, detached: true });
  let browser: Browser | undefined;

  try {
    await waitForServer(`${base}/report${query}`, server);
    try {
      browser = await chromium.launch({ channel: 'chrome' });
    } catch (error) {
      fail(`could not open Google Chrome. Install it from google.com/chrome. (${error instanceof Error ? error.message.split('\n')[0] : error})`);
    }

    const slug = periodSlug(period);
    const folder = path.join(process.cwd(), 'reports', slug);
    await mkdir(path.join(folder, 'slides'), { recursive: true });

    // The PDF: laid out at the printed page's width, in the print (light) theme.
    const document = await browser.newPage({ viewport: { width: PRINT_WIDTH, height: 1000 } });
    await document.emulateMedia({ media: 'print' });
    await document.goto(`${base}/report${query}`, { waitUntil: 'networkidle' });
    await settle(document);
    const pdf = path.join(folder, `devrel-report-${slug}.pdf`);
    await document.pdf({ path: pdf, format: 'Letter', printBackground: true });

    // The slides: laid out at 960×540 and captured at 2× for 1920×1080.
    const slides = await browser.newPage({ viewport: { width: 1000, height: 640 }, deviceScaleFactor: 2 });
    await slides.goto(`${base}/report/slides${query}`, { waitUntil: 'networkidle' });
    await settle(slides);
    const names: string[] = [];
    for (const [i, slide] of (await slides.locator('[data-slide]').all()).entries()) {
      await slide.scrollIntoViewIfNeeded();
      const box = await slide.boundingBox();
      if (!box) continue;
      const name = `${String(i + 1).padStart(2, '0')}-${await slide.getAttribute('data-slide')}.png`;
      // A clip on whole pixels, so each image is exactly 1920×1080.
      await slides.screenshot({
        path: path.join(folder, 'slides', name),
        clip: { x: Math.round(box.x), y: Math.round(box.y), width: SLIDE_WIDTH, height: SLIDE_HEIGHT },
      });
      names.push(name);
    }

    console.log(`report: ${periodTitle(period)}${period.complete ? '' : ' (in progress)'}`);
    console.log(`  ${path.relative(process.cwd(), pdf)}`);
    for (const name of names) console.log(`  ${path.relative(process.cwd(), path.join(folder, 'slides', name))}`);
  } finally {
    await browser?.close();
    try {
      process.kill(-server.pid!, 'SIGTERM');
    } catch {
      server.kill();
    }
  }
}

main().catch((error: unknown) => fail(error instanceof Error ? error.message : String(error)));
