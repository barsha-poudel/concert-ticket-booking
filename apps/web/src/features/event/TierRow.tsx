import type { TierAvailability } from '@tickets/shared';
import { formatCount, formatPrice } from '../../lib/format.ts';
import { TIER_COLOR } from '../../lib/tiers.ts';

interface Props {
  tier: TierAvailability;
  quantity: number;
  canAdd: boolean;
  onChange: (quantity: number) => void;
}

export function TierRow({ tier, quantity, canAdd, onChange }: Props) {
  const soldOut = tier.available === 0;
  const low = !soldOut && tier.available <= Math.max(5, tier.total * 0.1);

  return (
    <li className="flex items-start gap-3 border-rule border-b px-5 py-4">
      <span className={`mt-1.5 size-3.5 shrink-0 rounded-full ${TIER_COLOR[tier.code].bg}`} />
      <div className="min-w-0 flex-1">
        <h3 className="text-lg leading-snug font-bold">{tier.name}</h3>
        <p className="text-sm text-mute">{tier.description}</p>
        <p className={`mt-1 text-sm font-semibold ${low || soldOut ? 'text-alert' : ''}`}>
          {soldOut
            ? 'None left right now'
            : `${low ? 'Only ' : ''}${formatCount(tier.available)} of ${formatCount(tier.total)} left`}
        </p>
      </div>
      <div className="flex flex-col items-end gap-2">
        <p className="text-lg leading-snug font-bold tabular-nums">
          {formatPrice(tier.priceCents)}
        </p>
        <fieldset className="flex items-center gap-1">
          <legend className="sr-only">{tier.name} quantity</legend>
          <StepButton
            label={`Remove one ${tier.name} ticket`}
            disabled={quantity === 0}
            onClick={() => onChange(quantity - 1)}
            icon="M4 10h12"
          />
          <output className="w-7 text-center text-lg font-bold tabular-nums">{quantity}</output>
          <StepButton
            label={`Add one ${tier.name} ticket`}
            disabled={!canAdd}
            onClick={() => onChange(quantity + 1)}
            icon="M4 10h12M10 4v12"
          />
        </fieldset>
      </div>
    </li>
  );
}

function StepButton(props: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  icon: string;
}) {
  return (
    <button
      type="button"
      aria-label={props.label}
      disabled={props.disabled}
      onClick={props.onClick}
      className="grid size-11 place-items-center rounded-full border border-rule text-ink transition-colors hover:border-ink disabled:text-[#b9b9c2] disabled:hover:border-rule"
    >
      <svg viewBox="0 0 20 20" className="size-5 stroke-current stroke-2" aria-hidden="true">
        <path d={props.icon} strokeLinecap="round" />
      </svg>
    </button>
  );
}
