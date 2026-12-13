import { useEffect, useState } from 'react';
import { ProgressDialog } from '../../components/ProgressDialog.tsx';
import { Spinner } from '../../components/Spinner.tsx';
import { formatPrice } from '../../lib/format.ts';
import { MockPayLogo } from './MockPayLogo.tsx';
import { lastDigits, type TestCard } from './testCards.ts';

const USUAL_WAIT_MS = 4500;
const SHOW_APPROVED_MS = 1600;

interface Props {
  totalCents: number;
  /** Unknown after a page refresh: the server does not store card details. */
  card: TestCard | null;
  /** From the server: the bank said yes and the tickets are sold. */
  approved: boolean;
  onFinished: () => void;
}

/** Shows what is really going on: it waits for the server and never runs on a fake timeline. */
export function PaymentDialog({ totalCents, card, approved, onFinished }: Props) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), USUAL_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);

  // Long enough to see that it worked, before the tickets appear.
  useEffect(() => {
    if (!approved) return;
    const timer = setTimeout(onFinished, SHOW_APPROVED_MS);
    return () => clearTimeout(timer);
  }, [approved, onFinished]);

  const [title, text] = approved
    ? ['Payment approved', 'Getting your tickets ready.']
    : slow
      ? [
          'Checking your payment',
          'The bank is taking longer than usual. Stay on this page and do not pay again.',
        ]
      : [
          'Contacting your bank',
          'This usually takes a few seconds. Please do not close this page.',
        ];

  return (
    <ProgressDialog label="Payment">
      <div className="flex items-center justify-between border-rule border-b px-5 py-3">
        <MockPayLogo />
        <p className="font-bold tabular-nums">{formatPrice(totalCents)}</p>
      </div>
      <div className="px-6 pt-9 pb-8 text-center">
        {approved ? <Tick /> : <Spinner className="mx-auto size-16 text-brand" />}
        <div role="status" className="mt-6 min-h-24">
          <p className="billing text-3xl">{title}</p>
          <p className="mt-2 text-mute">{text}</p>
        </div>
        <p className="text-sm">Encore{card && `, test card ending ${lastDigits(card)}`}</p>
      </div>
    </ProgressDialog>
  );
}

function Tick() {
  return (
    <svg viewBox="0 0 64 64" className="mx-auto size-16 fill-none" aria-hidden="true">
      <circle cx="32" cy="32" r="32" className="fill-[#12805c]" />
      <path
        d="m19 33 9 9 18-19"
        pathLength="1"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="animate-draw stroke-white motion-reduce:animate-none"
      />
    </svg>
  );
}
