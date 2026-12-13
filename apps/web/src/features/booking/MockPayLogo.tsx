/** An invented payment company, so the demo does not borrow a real one's name. */
export function MockPayLogo() {
  return (
    <p className="flex items-center gap-2 text-sm">
      <svg viewBox="0 0 20 20" className="size-4 fill-none stroke-ink stroke-2" aria-hidden="true">
        <rect x="4" y="9" width="12" height="8" rx="1.5" />
        <path d="M6.5 9V6.5a3.5 3.5 0 0 1 7 0V9" />
      </svg>
      <span className="font-bold">MockPay</span>
      <span className="rounded-sm bg-[#ffe9b8] px-1.5 py-0.5 font-semibold">Test mode</span>
    </p>
  );
}
