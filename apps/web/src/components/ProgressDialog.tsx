import { type ReactNode, useEffect, useRef } from 'react';

interface Props {
  label: string;
  children: ReactNode;
}

/**
 * Covers the page while something runs that must not be interrupted or started twice. It has no
 * close button on purpose: whoever shows it also removes it.
 */
export function ProgressDialog({ label, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={label}
      onCancel={(e) => e.preventDefault()}
      className="m-auto w-[min(26rem,calc(100vw-2rem))] overflow-hidden rounded-xl bg-white text-ink shadow-2xl backdrop:bg-night/70"
    >
      {children}
    </dialog>
  );
}
