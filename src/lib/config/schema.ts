// The shape of devrel.config.ts: everything specific to one organization.
// Secrets (API keys, tokens) never go here; they stay in .env.

import { z } from 'zod';

const text = z.string().trim().min(1, 'must not be empty');

const list = z
  .array(text)
  .default([])
  .refine((items) => new Set(items).size === items.length, 'must not contain duplicates');

export const configSchema = z.strictObject({
  org: z.strictObject({
    /** Your organization's name. */
    name: text,
    url: z.url('must be a full URL, e.g. https://example.com').optional(),
    logo: z
      .strictObject({
        /** A path under public/ (e.g. /logo.svg) or a full URL. */
        src: text,
        alt: text.optional(),
      })
      .optional(),
  }),

  theme: z
    .strictObject({
      /** Name of a theme preset: 'default', or one you added (see src/theme/default.css). */
      preset: text.default('default'),
      /** Font family names. Anything left out uses the system font. */
      fonts: z
        .strictObject({
          heading: text.optional(),
          body: text.optional(),
          mono: text.optional(),
          /**
           * Stylesheets that load the fonts named above: full URLs (e.g. a
           * Google Fonts link) or paths under public/ (e.g. /fonts/fonts.css).
           * Not needed for fonts already installed on your viewers' devices.
           */
          stylesheets: list,
        })
        .prefault({}),
    })
    .prefault({}),

  /**
   * DevRel attribution activations: visits to one page through links that
   * DevRel shares. Every DevRel link points at `destination` and carries the
   * same campaign and marker; utm_source and utm_medium change per post.
   *
   *   https://example.com/cli?utm_source=linkedin&utm_medium=social&utm_campaign=launch&team=dr
   *
   * Leave out to hide the activations chart.
   */
  activations: z
    .strictObject({
      /** The page DevRel links lead to, without the query string. */
      destination: z.url('must be a full URL, e.g. https://example.com/cli'),
      /** The utm_campaign value every DevRel link carries. */
      campaign: text,
      /** An extra query parameter that marks a link as DevRel's, e.g. team=dr. */
      marker: z.strictObject({ key: text, value: text }),
    })
    .optional(),
});

/** What you write in devrel.config.ts. Only `org.name` is required. */
export type DevrelConfigInput = z.input<typeof configSchema>;

/** The validated config, with every default filled in. */
export type DevrelConfig = z.output<typeof configSchema>;

/** Gives devrel.config.ts type checking and editor autocomplete. */
export function defineConfig(config: DevrelConfigInput): DevrelConfigInput {
  return config;
}

export class ConfigError extends Error {
  readonly problems: string[];

  constructor(problems: string[]) {
    super(
      [
        'Invalid DevRel config. Fix config/devrel.config.ts (or devrel.config.example.ts if you have not created your own):',
        ...problems.map((p) => `  - ${p}`),
      ].join('\n'),
    );
    this.name = 'ConfigError';
    this.problems = problems;
  }
}

function describe(issue: z.core.$ZodIssue): string {
  const path = issue.path.join('.');
  if (issue.code === 'unrecognized_keys') {
    const keys = issue.keys.map((k) => (path ? `${path}.${k}` : k)).join(', ');
    return `${keys}: unknown setting (check the spelling)`;
  }
  if (issue.code === 'invalid_type' && issue.input === undefined) return `${path}: is required`;
  if (issue.code === 'invalid_type') return `${path}: must be ${/^[aeiou]/.test(issue.expected) ? 'an' : 'a'} ${issue.expected}`;
  return `${path || 'config'}: ${issue.message}`;
}

/** Validates a config and fills in defaults. Throws a ConfigError listing every problem. */
export function parseConfig(input: unknown): DevrelConfig {
  const result = configSchema.safeParse(input, { reportInput: true });
  if (!result.success) throw new ConfigError(result.error.issues.map(describe));
  return result.data;
}
