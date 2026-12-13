import type { ReactNode } from 'react';

/** Grey shapes in the place of content that is on its way. */
export function Loading({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="status" className="animate-pulse motion-reduce:animate-none">
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

export const Block = ({ className }: { className: string }) => (
  <div className={`rounded-lg bg-[#e4e4e9] ${className}`} />
);

export function PageSkeleton({ label }: { label: string }) {
  return (
    <main className="min-h-[calc(100vh-4rem)] bg-panel">
      <Loading label={label}>
        <div className="page grid gap-8 py-10 lg:grid-cols-[minmax(0,1fr)_24rem]">
          <div className="space-y-5">
            <Block className="h-12 w-56" />
            <Block className="h-64" />
            <Block className="h-12 w-40" />
          </div>
          <Block className="h-96" />
        </div>
      </Loading>
    </main>
  );
}
