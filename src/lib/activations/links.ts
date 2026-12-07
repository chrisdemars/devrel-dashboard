// DevRel links: the URL every DevRel post shares. They all point at one page
// and carry the same campaign and marker; utm_source and utm_medium say where
// each link was posted.
//
//   https://example.com/cli?utm_source=linkedin&utm_medium=social&utm_campaign=launch&team=dr

import type { DevrelConfig } from '../config/schema';

export type ActivationsConfig = NonNullable<DevrelConfig['activations']>;

/** The label for a link without utm_source or utm_medium. */
export const NOT_SET = '(not set)';

/** Sources and mediums are compared lowercase and trimmed, so "LinkedIn" and "linkedin " count as one. */
export function normalizeLabel(value: string | null | undefined): string {
  const cleaned = (value ?? '').trim().toLowerCase();
  return cleaned || NOT_SET;
}

/** Origin and path, without a trailing slash (except the root), for comparing pages. */
function pageKey(url: URL): string {
  const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname;
  return `${url.origin}${path}`;
}

/** The DevRel link for one place it is posted. */
export function buildLink(config: ActivationsConfig, source: string, medium: string): string {
  const url = new URL(config.destination);
  url.search = '';
  url.searchParams.set('utm_source', source.trim().toLowerCase());
  url.searchParams.set('utm_medium', medium.trim().toLowerCase());
  url.searchParams.set('utm_campaign', config.campaign);
  url.searchParams.set(config.marker.key, config.marker.value);
  return url.toString();
}

/** The link structure with placeholders for the parts that change, for showing on the dashboard. */
export function linkTemplate(config: ActivationsConfig): string {
  return buildLink(config, 'SOURCE', 'MEDIUM').replace('utm_source=source', 'utm_source=<source>').replace('utm_medium=medium', 'utm_medium=<medium>');
}

/**
 * Reads a link and returns its source and medium when it is a DevRel link:
 * it points at the destination page and carries the campaign and the marker.
 * Anything else returns null.
 */
export function parseLink(link: string, config: ActivationsConfig): { source: string; medium: string } | null {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  if (pageKey(url) !== pageKey(new URL(config.destination))) return null;

  const params = url.searchParams;
  const same = (value: string | null, expected: string) => value?.trim().toLowerCase() === expected.trim().toLowerCase();
  if (!same(params.get('utm_campaign'), config.campaign)) return null;
  if (!same(params.get(config.marker.key), config.marker.value)) return null;

  return { source: normalizeLabel(params.get('utm_source')), medium: normalizeLabel(params.get('utm_medium')) };
}
