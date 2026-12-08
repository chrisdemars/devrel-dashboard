import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ReportView } from '@/components/report/report-view';

export const metadata: Metadata = { title: 'DevRel impact slides' };

export default function ReportSlidesPage({ searchParams }: PageProps<'/report/slides'>) {
  return (
    <main className="flex flex-1 flex-col gap-8">
      <Suspense fallback={<div aria-hidden="true" className="h-96 rounded-card border border-line bg-surface" />}>
        <ReportView searchParams={searchParams} view="slides" />
      </Suspense>
    </main>
  );
}
