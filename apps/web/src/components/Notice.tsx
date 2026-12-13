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
      className={`rounded-lg px-4 py-3 ${problem ? 'bg-[#ffece8] text-alert' : 'bg-tint'}`}
    >
      <p className="font-semibold">{title}</p>
      {children && <div className="mt-1 text-ink">{children}</div>}
    </div>
  );
}
