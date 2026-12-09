import Link from 'next/link';
import { APP_NAME } from '@/lib/app';
import config from '@/lib/config';
import { dataMode } from '@/lib/data/mode';
import { NavLinks } from './nav-links';
import { ThemeToggle } from './theme-toggle';

/** The app name, linking back to the home page. */
function Brand() {
  const { name, logo } = config.org;
  return (
    <Link href="/" className="flex shrink-0 items-center gap-2.5 rounded-md font-semibold tracking-tight hover:text-ink">
      {logo && (
        // A plain <img>: logos are usually SVGs of unknown size, which next/image cannot size or optimize.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logo.src} alt={logo.alt ?? name} className="h-6 w-auto" />
      )}
      {APP_NAME}
    </Link>
  );
}

/** The header shown on every page. Hidden in print. */
export function SiteNav() {
  return (
    <header className="sticky top-0 z-10 border-b border-line bg-page/90 backdrop-blur print:hidden">
      <div className="mx-auto flex h-12 w-full max-w-shell items-center justify-between gap-4 px-4">
        <div className="flex min-w-0 items-center gap-3">
          <Brand />
          {dataMode() === 'sample' && (
            <span
              title="These numbers are generated for a fictional organization. They are not real."
              className="rounded-full border border-line px-2.5 py-1 font-mono text-[0.65rem] tracking-[0.14em] whitespace-nowrap text-warning uppercase"
            >
              Sample data
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          <NavLinks
            links={[
              { href: '/', label: 'Activations' },
              ...(config.installs ? [{ href: '/installs', label: 'Installs' }] : []),
              { href: '/report', label: 'Report' },
            ]}
          />
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
