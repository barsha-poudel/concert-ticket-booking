import type { TierAvailability } from '@tickets/shared';
import { formatCount, formatPrice } from '../../lib/format.ts';

interface Props {
  tier: TierAvailability;
  quantity: number;
  /** How many more tickets this booking may contain. */
  roomLeft: number;
  onChange: (quantity: number) => void;
}

export function TierPicker({ tier, quantity, roomLeft, onChange }: Props) {
  const soldOut = tier.available === 0;
  const low = !soldOut && tier.available <= Math.max(5, tier.total * 0.1);

  return (
    <li className="flex flex-wrap items-center gap-x-6 gap-y-3 border-rule border-t py-5">
      <div className="min-w-0 flex-[1_1_16rem]">
        <h3 className="text-xl font-bold">{tier.name}</h3>
        <p className="text-mute">{tier.description}</p>
        <p className={`mt-1 text-sm font-semibold ${low || soldOut ? 'text-alert' : ''}`}>
          {soldOut
            ? 'Sold out for now'
            : `${low ? 'Only ' : ''}${formatCount(tier.available)} of ${formatCount(tier.total)} left`}
        </p>
      </div>
      <p className="poster w-20 text-3xl tabular-nums">{formatPrice(tier.priceCents)}</p>
      <fieldset className="flex items-center rounded-lg border border-rule">
        <legend className="sr-only">{tier.name} quantity</legend>
        <StepButton
          label={`Remove one ${tier.name} ticket`}
          disabled={quantity === 0}
          onClick={() => onChange(quantity - 1)}
        >
          −
        </StepButton>
        <output className="w-9 text-center text-lg font-bold tabular-nums">{quantity}</output>
        <StepButton
          label={`Add one ${tier.name} ticket`}
          disabled={quantity >= tier.available || roomLeft === 0}
          onClick={() => onChange(quantity + 1)}
        >
          +
        </StepButton>
      </fieldset>
    </li>
  );
}

function StepButton(props: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      aria-label={props.label}
      disabled={props.disabled}
      onClick={props.onClick}
      className="size-12 rounded-lg text-2xl text-cobalt hover:bg-tint disabled:text-rule disabled:hover:bg-transparent"
    >
      {props.children}
    </button>
  );
}
