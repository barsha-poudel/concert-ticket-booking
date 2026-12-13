/** Decorative. The text next to it says what is happening. */
export function Spinner({ className = 'size-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={`shrink-0 animate-spin fill-none motion-reduce:[animation-duration:3s] ${className}`}
    >
      <circle cx="12" cy="12" r="9" strokeWidth="3" className="stroke-current opacity-25" />
      <path
        d="M12 3a9 9 0 0 1 9 9"
        strokeWidth="3"
        strokeLinecap="round"
        className="stroke-current"
      />
    </svg>
  );
}
