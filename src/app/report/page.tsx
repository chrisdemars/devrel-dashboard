import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ReportView } from '@/components/report/report-view';

export const metadata: Metadata = { title: 'DevRel impact report' };

export default function ReportPage({ searchParams }: PageProps<'/report'>) {
  return (
    <main className="flex flex-1 flex-col gap-8">
      <Suspense fallback={<div aria-hidden="true" className="h-96 rounded-card border border-line bg-surface" />}>
        <ReportView searchParams={searchParams} view="document" />
      </Suspense>
    </main>
  );
}
