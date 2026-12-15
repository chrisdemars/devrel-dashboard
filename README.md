# devrel-dashboard
[![CI](https://github.com/chrisdemars/devrel-dashboard/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/chrisdemars/devrel-dashboard/actions/workflows/ci.yml)

An open-source dashboard for Developer Relations.

> **Status:** starting over. The app shell (header, footer, dark and light themes) is in place; the pages are being rebuilt.

Built with Next.js 16, TypeScript and Tailwind CSS 4.

## Setup
Requires Node 22.9 or later.

```sh
npm install
npm run dev             # http://localhost:3000
```

A fresh clone runs as is, using the example config. To use your own:

```sh
mkdir config && cp devrel.config.example.ts config/devrel.config.ts
cp .env.example .env
```

| Command | What it does |
|---|---|
| `npm run dev` | Start in development mode |
| `npm run build` / `npm start` | Production build and server |
| `npm test` | Unit tests (Vitest) |
| `npm run lint` / `npm run typecheck` | ESLint and TypeScript checks |
| `npm run collect:installs` | Collect CLI installs by platform into `data/installs.json`. See [Installs](#installs) |
| `npm run report` | Download the DevRel impact report: a PDF and slide-ready PNGs. See [Report](#report) |

## Configuration
`config/devrel.config.ts` holds your organization's settings. Only `org.name` is required.

| Setting | What it does | Default |
|---|---|---|
| `org.name` | Your organization's name | required |
| `org.url` | Your website | none |
| `org.logo` | `{ src, alt }`, shown beside the app name | none |
| `theme.preset` | The color preset. See [Theme](#theme) | `default` |
| `theme.fonts` | Heading, body and mono font families, and the stylesheets that load them | system fonts |
| `activations` | The DevRel link structure: `destination`, `campaign` and `marker`, and `hubspot` to count sign-ups. See [Activations](#activations) | none (chart hidden) |
| `installs` | The setup guide's install methods and where each one's numbers come from. See [Installs](#installs) | none (page hidden) |

Keys and tokens never go in the config; they belong in `.env`, which is gitignored. `DATA_MODE=sample` (the default) shows a "Sample data" badge in the header.

## Activations
The home page charts **DevRel attribution activations**: visits to one page through links DevRel shares, or sign-ups that came through them. Every DevRel link points at the same page and carries the same campaign and marker; `utm_source` and `utm_medium` say where it was posted:

```
https://example.com/cli?utm_source=linkedin&utm_medium=social&utm_campaign=launch&team=dr
```

Set the structure in the `activations` section of your config. The dashboard shows activations per day or week (total, or split by source or medium), the change against the previous period, and totals by source, by medium and by source and medium pair.

With `DATA_MODE=sample` the numbers are generated. With `DATA_MODE=local` they are read from `data/activations.json` (gitignored), which `npm run collect` fills from Google Analytics 4: sessions that landed on the destination page with the campaign and the marker, by day, source and medium. Each run fetches the last 7 days again (365 on the first run, or `npm run collect -- --days 90`).

To connect GA4:

1. Make sure the GA4 tag runs on the destination page.
2. In the Google Cloud console, enable the Google Analytics Data API, create a service account and save its JSON key in `secrets/` (gitignored).
3. In GA4, Admin > Property access management, add the service account's email as a Viewer.
4. In `.env`, set `GA4_PROPERTY_ID` (Admin > Property details) and `GOOGLE_APPLICATION_CREDENTIALS` (the key file's path). See `.env.example`.

To leave out your own test clicks, list their sources in `exclude`, for example `exclude: ['test']` (for HubSpot visits, the label it shows, such as `test / test`). They stay in the collected files and are only left out of the charts and the report.

### Sign-ups from HubSpot

If your sign-up flow saves the DevRel link's `utm_source`, `utm_medium`, `utm_campaign` and marker on the new HubSpot contact, the chart can count sign-ups instead of visits. Add `hubspot` to the `activations` section with the contact properties' internal names:

```ts
activations: {
  destination: 'https://example.com/cli',
  campaign: 'launch',
  marker: { key: 'team', value: 'dr' },
  hubspot: { properties: { date: 'signup_date', source: 'signup_source', medium: 'signup_medium', campaign: 'signup_campaign', team: 'signup_team' } },
},
```

A contact counts when its team property equals the marker's value or its campaign property equals `campaign`, on the day in its date property. `npm run collect` then recounts every DevRel sign-up on each run (`--days` does not apply) and asks HubSpot for those five properties only: no names or emails.

1. In HubSpot, Settings > Integrations > Private apps, use or create an app with the `crm.objects.contacts.read` scope. Read only is enough.
2. In `.env`, set `HUBSPOT_ACCESS_TOKEN` to the app's access token.

To leave out colleagues trying the product, add `excludeEmailDomains: ['example.com']` to `hubspot` with your company's email domains (up to 5). HubSpot's search leaves those contacts out, so emails are still never fetched.

#### Visits from HubSpot

Add `visits: true` to `hubspot` to also count visits through DevRel links from HubSpot's traffic analytics: sessions whose `utm_campaign` is the DevRel campaign, by day. The dashboard shows them in their own section under sign-ups, with the share of visits that signed up, and the report adds both. `npm run collect` recounts the last 365 days into `data/visits.json` on each run.

HubSpot does not return the links' exact `utm_source` and `utm_medium` for visits. It groups them by its own channel (social, email, other, and so on) and a label (for example "LinkedIn"), and the dashboard shows those. The private app needs the `business-intelligence` scope, and your HubSpot plan must include API access to traffic analytics.

The file looks like this:

```json
{
  "updated": "2026-12-07T18:00:00Z",
  "rows": [{ "date": "2026-12-07", "source": "linkedin", "medium": "social", "count": 12 }]
}
```

## Installs
The `/installs` page charts **CLI installs by platform**: how often the CLI is installed through each method in your setup guide, from each platform's public statistics. These are all installs, **not attributed to DevRel**, and every chart says so.

List each install method in the `installs` section of your config, with the `source` its numbers come from:

| `source.type` | Numbers | `packages` |
|---|---|---|
| `npm` | Daily downloads from the npm downloads API | npm package names |
| `pypi` | Daily downloads from pypistats.org (pip, pipx, uv), without mirrors, counting only those that report an operating system: most bots and scanners report none | PyPI project names |
| `docker-hub` | Docker Hub's running pull count, compared day to day | Images, `namespace/name` |
| `github-releases` | Release asset downloads, compared day to day | Repos, `owner/name` |
| `none` | No public statistics (a custom Homebrew tap, a self-hosted apt or yum repo, an install script). Shown as "No data available", never as 0 | none; add a `reason` |

Several names on one platform are added together, e.g. a package and its older alias.

**Launch.** Before release, every download comes from your own testing, CI, registry mirrors and scanners. Set `installs.launch` to the release day (`YYYY-MM-DD`) and counting starts at 00:00 UTC that day; the platforms count days in UTC. Until then the page says the CLI is not released yet. The table also shows each platform's **pre-launch baseline**: its average downloads a day over the 30 days before launch (from its first download, if that came later), the background level to read the launch numbers against. No keys are needed; `GITHUB_TOKEN` in `.env` is optional and only raises GitHub's rate limit.

`npm run collect:installs` fetches every platform into `data/installs.json` (gitignored). Run it at least once a day, just before midnight UTC, by hand, with cron or with a scheduled CI job; running it every hour keeps the numbers fresh and survives a late or skipped run. Docker Hub and GitHub only give running totals, so their daily numbers come from the last snapshot of each UTC day (a run up to 3 hours after midnight still closes the day before, if nothing else did). They start after the second daily snapshot, and pypistats keeps only about 180 days, so older days are kept from earlier runs. With `DATA_MODE=sample` the numbers are generated.

Downloads and pulls are counted as each platform counts them: they include CI runs and reinstalls, so they are not unique users.

## Report
`/report` is the **DevRel impact report** for leadership, and `npm run report` downloads it: a PDF to email, and slide-ready PNGs (1920×1080, one per headline or chart) to drop into a deck. Nothing is uploaded or sent.

- **Headline:** DevRel attribution activations for the period, the change on the 30 days before, the top sources and mediums, and a plain-language summary.
- **Launch:** with `installs.launch` set, reports cover 30-day periods counted from launch: period 1 is the launch day and the 29 days after, with launch week called out; later periods are compared with the launch period too. Without it, a report covers the 30 days up to yesterday.
- **Installs, for context only:** labelled "All installs, not attributed to DevRel", with each platform's pre-launch baseline.

```sh
npm run report                  # the latest finished period
npm run report -- --period 2    # a given period
npm run report -- --no-build    # reuse the last production build
```

It builds the app, starts it on a free port and uses your installed Google Chrome to print the PDF and capture the slides. Files go to `reports/<from>_<to>/` (gitignored). It uses `DATA_MODE` from `.env`; in sample mode every page says the numbers are not real.

## Deploy to Netlify

The collected files stay out of git and out of the build. On Netlify the dashboard reads them from Netlify Blobs instead, so new numbers show on the next page load with no new deploy:

1. Deploy: set `NETLIFY_SITE_ID` in `.env`, log in once with `npx netlify-cli login`, then run `npm run deploy:netlify`. It builds the last commit from a clean copy, so `.env` and `data/` never leave your machine. Deploy again only when the code changes.
2. In the site's environment variables on Netlify, set `DATA_MODE=netlify`, then deploy once more. Pages read the store with plain HTTP requests: the `@netlify/blobs` client hangs inside a Next.js page render on Netlify.
3. After each collection, run `npm run upload:data`. It checks `data/installs.json` and `data/activations.json` and uploads them to the site's `devrel-data` store. It needs `NETLIFY_SITE_ID` and a personal access token in `NETLIFY_AUTH_TOKEN`. In a scheduled CI job, keep both as repository secrets and run it as the last step.

Netlify sites are public unless you change the project's visibility (Project configuration > General > Visitor access).

## Theme
The dashboard is dark by default, with a light theme behind the toggle in the header. Printing always uses the light theme.

**Colors.** All colors are tokens in one file, `src/theme/default.css`: a dark and a light value for each of the page, surfaces, text, accent, states and eight chart colors. To use your own colors without editing shared files:

1. Copy `src/theme/default.css` to a new file, such as `src/theme/acme.css`. Change the selector to `[data-preset='acme']` and edit the values.
2. Create `config/theme.css` containing `@import '../src/theme/acme.css';`.
3. Set `theme: { preset: 'acme' }` in `config/devrel.config.ts`.

`npm test` then checks your preset: it must define every token, text must meet WCAG AA contrast (4.5:1) on every surface, and chart colors must reach 3:1 on cards.

The eight chart colors are a set. Their order keeps neighboring series distinguishable for color-blind readers, so change them together.

**Fonts.** System fonts are used unless you name your own. Give the family names and a stylesheet that loads them, either a full URL or a file under `public/`:

```ts
theme: {
  fonts: {
    heading: 'Inter',
    body: 'Inter',
    mono: 'JetBrains Mono',
    stylesheets: ['https://fonts.googleapis.com/css2?family=Inter:wght@400..700&family=JetBrains+Mono:wght@400..700&display=swap'],
  },
},
```

A stylesheet URL on another site, such as Google Fonts, is requested by each viewer's browser. Host the fonts under `public/` if you'd rather avoid that.

**Logo.** Optional. Put the file under `public/` and set `org.logo` to `{ src: '/logo.svg', alt: 'Acme' }`. It appears beside the app name in the header.

## Project layout
```
devrel.config.example.ts   Example org config (copy to config/devrel.config.ts)
src/app/                   Next.js App Router: the layout (header and footer) and the home page
src/components/shell/      Header and theme toggle
src/components/ui/         Building blocks: Card, Headline, Eyebrow and more
src/theme/                 Color tokens: the default preset and the dark, light and print mapping
src/lib/config/            Config schema, defaults and validation
test/                      Unit tests
```

## Contributing
Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) for setup and the checks to run, and follow the [code of conduct](CODE_OF_CONDUCT.md). Report security issues privately, as described in [SECURITY.md](SECURITY.md).

## License
[MIT](LICENSE)
