import { Suspense } from 'react';
import { Activations, ActivationsFallback } from '@/components/activations/activations';
import { Card, Eyebrow, Headline } from '@/components/ui';
import config from '@/lib/config';

export default function Home({ searchParams }: PageProps<'/'>) {
  const activations = config.activations;

  return (
    <main className="flex flex-1 flex-col gap-8">
      <header className="flex flex-col gap-4">
        <Eyebrow>DevRel attribution</Eyebrow>
        <Headline lead="DevRel Attribution" accent="Activations" />
        {activations && (
          <p className="max-w-2xl text-muted">
            Each activation is a visit to <span className="text-ink">{activations.destination}</span> through a link DevRel
            shared. utm_source and utm_medium show where each visit came from.
          </p>
        )}
      </header>

      {activations ? (
        <Suspense fallback={<ActivationsFallback />}>
          <Activations config={activations} searchParams={searchParams} />
        </Suspense>
      ) : (
        <Card>
          <p className="text-sm text-muted">
            Add an <code className="font-mono text-ink">activations</code> section to your org config to track the links DevRel
            shares. See devrel.config.example.ts.
          </p>
        </Card>
      )}
    </main>
  );
}
