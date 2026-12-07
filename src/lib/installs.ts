// Install clicks: the closest thing to an install that can be measured from
// outside the product. Package managers never say who installed or why, but
// GA4 does record what a visitor clicks:
//
// - Outbound link clicks. GA4's enhanced measurement records every click on a
//   link to another site as a "click" event with the link's domain, with no
//   code on the page. A click from the install page to npmjs.com, Homebrew,
//   GitHub, PyPI or Docker Hub is a visitor heading off to install, and the
//   domain says with which package manager.
// - File downloads ("file_download", also enhanced measurement): a binary or
//   installer downloaded from the site.
// - Any event the site already sends for an install button or a copied
//   command, listed in `ga4.installEvents`.
//
// Pure functions, no I/O.

export interface PackageManager {
  id: string;
  label: string;
  /** Link domains that lead to it. A subdomain counts too. */
  domains: string[];
}

/** In display order. The order also fixes each one's chart color. */
export const PACKAGE_MANAGERS: PackageManager[] = [
  { id: 'npm', label: 'npm', domains: ['npmjs.com', 'npmjs.org'] },
  { id: 'homebrew', label: 'Homebrew', domains: ['brew.sh'] },
  { id: 'github', label: 'GitHub', domains: ['github.com'] },
  { id: 'pypi', label: 'PyPI', domains: ['pypi.org'] },
  { id: 'docker', label: 'Docker Hub', domains: ['hub.docker.com', 'docker.com', 'docker.io'] },
  { id: 'download', label: 'Download from the site', domains: [] },
  { id: 'install_button', label: 'Install button or copied command', domains: [] },
];

/** File types that are installers or archives of a binary, for downloads from the site. */
export const INSTALLER_EXTENSIONS = ['exe', 'msi', 'dmg', 'pkg', 'deb', 'rpm', 'apk', 'appimage', 'zip', 'gz', 'tgz', 'xz', 'whl'];

/** The GA4 events enhanced measurement sends for outbound clicks and downloads. */
export const LINK_EVENTS = ['click', 'file_download'];

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** An RE2 expression GA4 can match against `linkDomain`: any of the package manager domains. */
export function installDomainPattern(): string {
  const domains = PACKAGE_MANAGERS.flatMap((pm) => pm.domains).map(escape);
  return `(^|\\.)(${domains.join('|')})$`;
}

/**
 * The package manager an event points to, or undefined when it isn't an
 * install click (an outbound click to some other site, for example).
 */
export function packageManagerOf(event: string, linkDomain: string | undefined, installEvents: string[] = []): string | undefined {
  const name = event.trim().toLowerCase();
  const domain = (linkDomain ?? '').trim().toLowerCase().replace(/^www\./, '');
  const byDomain = PACKAGE_MANAGERS.find((pm) => pm.domains.some((d) => domain === d || domain.endsWith(`.${d}`)));
  if (installEvents.map((e) => e.toLowerCase()).includes(name)) return byDomain?.id ?? 'install_button';
  if (name === 'click') return byDomain?.id;
  if (name === 'file_download') return byDomain?.id ?? 'download';
  return undefined;
}

export function packageManagerLabel(id: string): string {
  return PACKAGE_MANAGERS.find((pm) => pm.id === id)?.label ?? id;
}
