import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Installs, InstallsFallback, NotAttributedNotice } from '@/components/installs/installs';
import { Card, Eyebrow, Headline } from '@/components/ui';
import config from '@/lib/config';

export const metadata: Metadata = { title: 'CLI installs by platform' };

export default function InstallsPage({ searchParams }: PageProps<'/installs'>) {
  const installs = config.installs;

  return (
    <main className="flex flex-1 flex-col gap-8">
      <header className="flex flex-col gap-4">
        <Eyebrow>Overall usage</Eyebrow>
        <Headline lead="CLI Installs" accent="By Platform" />
        <p className="max-w-2xl text-muted">
          How often the CLI is installed through each method in the setup guide, from each platform&apos;s public statistics.
          This is everyone who installs it, not only people DevRel reached.
        </p>
        <NotAttributedNotice />
      </header>

      {installs ? (
        <Suspense fallback={<InstallsFallback />}>
          <Installs config={installs} searchParams={searchParams} />
        </Suspense>
      ) : (
        <Card>
          <p className="text-sm text-muted">
            Add an <code className="font-mono text-ink">installs</code> section to your org config to chart CLI installs by
            platform. See devrel.config.example.ts.
          </p>
        </Card>
      )}
    </main>
  );
}
