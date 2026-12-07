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

## Configuration
`config/devrel.config.ts` holds your organization's settings. Only `org.name` is required.

| Setting | What it does | Default |
|---|---|---|
| `org.name` | Your organization's name | required |
| `org.url` | Your website | none |
| `org.logo` | `{ src, alt }`, shown beside the app name | none |
| `theme.preset` | The color preset. See [Theme](#theme) | `default` |
| `theme.fonts` | Heading, body and mono font families, and the stylesheets that load them | system fonts |
| `activations` | The DevRel link structure: `destination`, `campaign` and `marker`. See [Activations](#activations) | none (chart hidden) |

Keys and tokens never go in the config; they belong in `.env`, which is gitignored. `DATA_MODE=sample` (the default) shows a "Sample data" badge in the header.

## Activations
The home page charts **DevRel attribution activations**: visits to one page through links DevRel shares. Every DevRel link points at the same page and carries the same campaign and marker; `utm_source` and `utm_medium` say where it was posted:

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

The file looks like this:

```json
{
  "updated": "2026-12-07T18:00:00Z",
  "rows": [{ "date": "2026-12-07", "source": "linkedin", "medium": "social", "count": 12 }]
}
```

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
