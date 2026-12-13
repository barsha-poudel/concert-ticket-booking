import { type ReactNode, useEffect, useRef } from 'react';

interface Props {
  children: ReactNode;
  className?: string;
}

/** Receives focus when a new screen appears, so screen reader users hear where they are. */
export function PageTitle({ children, className = '' }: Props) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, []);
  return (
    <h1
      ref={ref}
      tabIndex={-1}
      className={`billing text-4xl outline-none sm:text-5xl ${className}`}
    >
      {children}
    </h1>
  );
}
