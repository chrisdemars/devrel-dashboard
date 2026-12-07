'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cx } from '@/components/ui/cx';

export interface NavLink {
  href: string;
  label: string;
}

/** The page links in the header, with the current page marked. */
export function NavLinks({ links }: { links: NavLink[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Pages" className="flex items-center gap-1">
      {links.map(({ href, label }) => {
        const current = href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={current ? 'page' : undefined}
            className={cx(
              'rounded-md px-2.5 py-1.5 font-mono text-[0.7rem] tracking-[0.14em] whitespace-nowrap uppercase hover:bg-raised hover:text-ink',
              current ? 'bg-raised text-ink' : 'text-muted',
            )}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
