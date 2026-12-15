// The shape of devrel.config.ts: everything specific to one organization.
// Secrets (API keys, tokens) never go here; they stay in .env.

import { z } from 'zod';
import { isDay } from '../dates';

const text = z.string().trim().min(1, 'must not be empty');

const list = z
  .array(text)
  .default([])
  .refine((items) => new Set(items).size === items.length, 'must not contain duplicates');

/** Docker Hub images and GitHub repos are written owner/name. */
const ownerName = z.string().trim().regex(/^[\w.-]+\/[\w.-]+$/, 'must be written owner/name, e.g. acme/cli');

const packages = <T extends z.ZodType<string>>(item: T) =>
  z
    .array(item)
    .min(1, 'must name at least one')
    .refine((items) => new Set(items).size === items.length, 'must not contain duplicates');

/**
 * Where a platform's numbers come from. Several names are added together,
 * e.g. a package and its older alias.
 */
const installSource = z.discriminatedUnion('type', [
  /** npm packages, from the npm downloads API. Daily downloads. */
  z.strictObject({ type: z.literal('npm'), packages: packages(text) }),
  /** PyPI projects (pip, pipx, uv), from pypistats.org, without mirrors. Daily downloads. */
  z.strictObject({ type: z.literal('pypi'), packages: packages(text) }),
  /** Docker Hub images (namespace/name). Hub gives a running pull total, so daily pulls come from daily snapshots. */
  z.strictObject({ type: z.literal('docker-hub'), packages: packages(ownerName) }),
  /** GitHub repos (owner/name): release asset downloads, a running total like Docker Hub. */
  z.strictObject({ type: z.literal('github-releases'), packages: packages(ownerName) }),
  /** A platform with no public statistics, e.g. a self-hosted apt repo or install script. Shown as "no public data". */
  z.strictObject({ type: z.literal('none'), reason: text.optional() }),
]);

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
      /**
       * Sources to leave out of the charts and the report, such as your own
       * test clicks: utm_source values, or for HubSpot visits the label it
       * shows (e.g. "test / test"). Compared without regard to case. The
       * collected files keep them; only what is shown changes.
       */
      exclude: z.array(text).default([]),
      /**
       * Count sign-ups recorded in HubSpot instead of visits counted by Google
       * Analytics. Your sign-up flow saves the DevRel link's utm values and
       * marker on the new contact; these are the contact properties it uses
       * (internal names). A contact counts when its team property equals the
       * marker's value or its campaign property equals `campaign`.
       */
      hubspot: z
        .strictObject({
          properties: z.strictObject({
            /** The day the person signed up (a date or datetime property). */
            date: text,
            source: text,
            medium: text,
            campaign: text,
            team: text,
          }),
          /**
           * Also count visits through DevRel links from HubSpot's traffic
           * analytics (sessions with utm_campaign = `campaign`), shown next to
           * sign-ups with the share of visits that signed up. Needs the private
           * app's business-intelligence scope.
           */
          visits: z.boolean().default(false),
          /**
           * Leave out sign-ups whose email address is at these domains, such
           * as your own company's (e.g. ["example.com"]), so colleagues trying
           * the product are not counted. HubSpot does the filtering: emails are
           * never fetched. At most 5 domains (HubSpot's limit on filters).
           */
          excludeEmailDomains: z
            .array(
              text.transform((domain) => domain.trim().toLowerCase().replace(/^@/, '')).pipe(
                z.string().regex(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/, 'Use a domain such as example.com'),
              ),
            )
            .max(5)
            .default([]),
        })
        .optional(),
    })
    .optional(),

  /**
   * CLI installs by platform: how often the CLI is installed through each
   * install method in your setup guide, from each platform's public
   * statistics. These are all installs, not ones attributed to DevRel.
   * Leave out to hide the installs page.
   */
  installs: z
    .strictObject({
      /** The setup guide the install methods come from, linked from the page. */
      guide: z.url('must be a full URL, e.g. https://example.com/docs/install').optional(),
      /**
       * The day the CLI is released, YYYY-MM-DD. Counting starts at 00:00 UTC
       * that day (the platforms count days in UTC). Before it the page says the
       * CLI is not released yet, and downloads before it (your own testing, CI,
       * mirrors and scanners) only set each platform's pre-launch baseline.
       * Leave out to count everything collected.
       */
      launch: z.string().refine(isDay, 'must be a date written as YYYY-MM-DD, e.g. 2026-12-09').optional(),
      /** One entry per install method in the guide, in the order it lists them. */
      platforms: z
        .array(
          z.strictObject({
            /** A short, stable ID: lowercase letters, digits and dashes. Collected data is stored under it. */
            id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, 'must be lowercase letters, digits and dashes, e.g. npm or docker-hub'),
            /** The name shown on the charts, e.g. "npm". */
            label: text,
            /** The install command from the guide, shown beside the numbers. */
            command: text.optional(),
            source: installSource,
          }),
        )
        .min(1, 'must list at least one platform')
        .refine((platforms) => new Set(platforms.map((p) => p.id)).size === platforms.length, 'must not repeat a platform id'),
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
