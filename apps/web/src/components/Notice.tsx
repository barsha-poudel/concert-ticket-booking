import type { ReactNode } from 'react';

interface Props {
  tone?: 'info' | 'problem';
  title: string;
  children?: ReactNode;
}

export function Notice({ tone = 'info', title, children }: Props) {
  const problem = tone === 'problem';
  return (
    <div
      role={problem ? 'alert' : 'status'}
      className={`rounded-md px-4 py-3 ${problem ? 'bg-[#fdecea] text-alert' : 'bg-[#e8f0fd]'}`}
    >
      <p className="font-bold">{title}</p>
      {children && <div className="mt-0.5 text-ink">{children}</div>}
    </div>
  );
}
