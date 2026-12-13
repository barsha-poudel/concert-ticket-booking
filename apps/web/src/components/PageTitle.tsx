import { type ReactNode, useEffect, useRef } from 'react';

/** Receives focus when a new screen appears, so screen reader users hear where they are. */
export function PageTitle({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <h2 ref={ref} tabIndex={-1} className="text-3xl font-extrabold outline-none sm:text-4xl">
      {children}
    </h2>
  );
}
