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
  },
});
