// Example org config, used until you create your own.
//
// To set up your organization, copy this file to config/devrel.config.ts and
// edit the copy. It is picked up automatically. Only `org.name` is required;
// everything else has a default (see src/lib/config/schema.ts).
//
// Keep secrets (API keys, tokens) out of this file. They belong in .env.

import { defineConfig } from '@/lib/config/schema';

export default defineConfig({
  org: {
    name: 'Acme',
    url: 'https://example.com',
    // logo: { src: '/logo.svg', alt: 'Acme' },
  },

  theme: {
    // 'default', or a preset you added (see src/theme/default.css).
    preset: 'default',
    // Fonts are optional; the system font is used for anything left out.
    // fonts: {
    //   heading: 'Inter',
    //   body: 'Inter',
    //   mono: 'JetBrains Mono',
    //   stylesheets: ['https://fonts.googleapis.com/css2?family=Inter:wght@400..700&family=JetBrains+Mono:wght@400..700&display=swap'],
    // },
  },

  // The links DevRel shares, for the activations chart. Each link points at
  // `destination` and adds utm_source and utm_medium for where it was posted:
  //   https://example.com/cli?utm_source=linkedin&utm_medium=social&utm_campaign=launch&team=dr
  activations: {
    destination: 'https://example.com/cli',
    campaign: 'launch',
    marker: { key: 'team', value: 'dr' },
    // Sources to leave out of the charts and report, e.g. your own test clicks:
    // exclude: ['test'],
    // To count sign-ups recorded in HubSpot instead of visits, name the contact
    // properties your sign-up flow fills from the link (see the README):
    // hubspot: { properties: { date: 'signup_date', source: 'signup_source', medium: 'signup_medium', campaign: 'signup_campaign', team: 'signup_team' } },
    // Add visits: true inside hubspot to also chart visits from HubSpot's traffic analytics.
    // Add excludeEmailDomains: ['example.com'] inside hubspot to leave out your own team's sign-ups.
  },

  // CLI installs by platform: one entry per install method in your setup
  // guide. `source` says where its public numbers come from: npm, pypi,
  // docker-hub (namespace/name), github-releases (owner/name), or none for a
  // method with no public statistics. List an older alias beside a package
  // to add the two together.
  installs: {
    guide: 'https://example.com/docs/install',
    // The release day, YYYY-MM-DD. Counting starts at 00:00 UTC that day; before
    // it the page says the CLI is not released yet.
    // launch: '2026-01-15',
    platforms: [
      { id: 'npm', label: 'npm', command: 'npm install --global acme-cli', source: { type: 'npm', packages: ['acme-cli'] } },
      { id: 'pypi', label: 'Python', command: 'pipx install acme-cli', source: { type: 'pypi', packages: ['acme-cli'] } },
      { id: 'docker', label: 'Docker', command: 'docker run acme/cli', source: { type: 'docker-hub', packages: ['acme/cli'] } },
      { id: 'download', label: 'Manual download', command: 'GitHub releases', source: { type: 'github-releases', packages: ['acme/cli'] } },
      {
        id: 'homebrew',
        label: 'Homebrew',
        command: 'brew install acme/tap/acme-cli',
        source: { type: 'none', reason: 'A custom tap: Homebrew publishes analytics only for its core formulae' },
      },
      { id: 'apt', label: 'apt', command: 'sudo apt-get install acme-cli', source: { type: 'none', reason: 'A self-hosted repository with no public statistics' } },
    ],
  },
});
