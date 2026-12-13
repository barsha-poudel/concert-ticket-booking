import type { TicketStatus, TicketSummary, TierAvailability, TierCode } from '@tickets/shared';
import { memo, useMemo, useState } from 'react';
import { formatPrice, plural } from '../../lib/format.ts';
import { TIER_COLOR } from '../../lib/tiers.ts';
import { layOutVenue, type Section, WIDTH } from './venueLayout.ts';

const STATUS_TEXT: Record<TicketStatus, string> = {
  available: 'available',
  held: 'in another basket',
  sold: 'sold',
};

/** Empty space at both sides of the drawing, cut off to show the map larger. */
const MARGIN = 55;

interface Props {
  tickets: TicketSummary[];
  tiers: TierAvailability[];
  selected: Partial<Record<TierCode, number>>;
  canAdd: (tier: TierCode) => boolean;
  onAdd: (tier: TierCode) => void;
}

/** Every ticket in the venue. Clicking a section adds a ticket from it. */
export function VenueMap({ tickets, tiers, selected, canAdd, onAdd }: Props) {
  const { sections, height } = useMemo(() => layOutVenue(tickets), [tickets]);
  const [hovered, setHovered] = useState<TierCode | null>(null);

  return (
    <figure>
      <svg viewBox={`${MARGIN} 0 ${WIDTH - 2 * MARGIN} ${height}`} className="block w-full">
        <title>Venue map</title>
        <Stage />
        {sections.map((section) => {
          const tier = tiers.find((t) => t.code === section.tier);
          if (!tier) return null;
          const enabled = canAdd(section.tier);
          const add = () => enabled && onAdd(section.tier);
          const colors = TIER_COLOR[section.tier];
          return (
            // biome-ignore lint/a11y/useSemanticElements: SVG has no button element.
            <g
              key={section.tier}
              role="button"
              tabIndex={0}
              aria-disabled={!enabled}
              aria-label={`Add a ${tier.name} ticket from the map, ${formatPrice(tier.priceCents)}`}
              onClick={add}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                e.preventDefault();
                add();
              }}
              onMouseEnter={() => setHovered(section.tier)}
              onMouseLeave={() => setHovered(null)}
              className={`transition-opacity motion-reduce:transition-none ${enabled ? 'cursor-pointer' : ''} ${
                hovered && hovered !== section.tier ? 'opacity-35' : ''
              }`}
            >
              <path
                d={section.outline}
                strokeWidth={hovered === section.tier ? 2.5 : 1.25}
                className={`fill-white ${hovered === section.tier ? colors.stroke : 'stroke-rule'}`}
              />
              <Spots section={section} selected={selected[section.tier] ?? 0} />
              <Tag section={section} tier={tier} />
            </g>
          );
        })}
      </svg>
      <figcaption className="mt-3 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm">
        {/* Labels on the map would be too small to read on a phone. */}
        {tiers.map((tier) => (
          <Key key={tier.code} className={TIER_COLOR[tier.code].bg} phoneOnly>
            {`${tier.name} ${formatPrice(tier.priceCents)}`}
          </Key>
        ))}
        <Key className="bg-brand">Your selection</Key>
        <Key className="border-2 border-ink/50 bg-white">In another basket</Key>
        <Key className="bg-[#d4d4db]">Sold</Key>
      </figcaption>
    </figure>
  );
}

/** Only redrawn when the tickets or the selection change, not on every hover. */
const Spots = memo(function Spots({ section, selected }: { section: Section; selected: number }) {
  const { fill, stroke } = TIER_COLOR[section.tier];
  const style: Record<TicketStatus, string> = {
    available: fill,
    held: `fill-white ${stroke}`,
    sold: 'fill-[#d4d4db]',
  };
  // The server hands out the lowest free numbers first, so these are the likely ones.
  let toMark = selected;
  return section.spots.map(({ ticket, x, y }) => {
    const marked = ticket.status === 'available' && toMark > 0;
    if (marked) toMark--;
    return (
      <circle
        key={ticket.label}
        cx={x}
        cy={y}
        r={section.dotRadius * (marked ? 1.25 : 1)}
        strokeWidth={ticket.status === 'held' ? 1.5 : 0}
        strokeOpacity={0.6}
        className={marked ? 'fill-brand' : style[ticket.status]}
      >
        <title>{`${ticket.label}, ${STATUS_TEXT[ticket.status]}`}</title>
      </circle>
    );
  });
});

function Tag({ section, tier }: { section: Section; tier: TierAvailability }) {
  const text =
    tier.available === 0
      ? `${tier.name}, none left`
      : `${tier.name} ${formatPrice(tier.priceCents)}`;
  const width = text.length * 8.6 + 26;
  return (
    <g transform={`translate(${section.tag.x} ${section.tag.y})`} className="max-sm:hidden">
      <title>{plural(tier.available, 'ticket')} left</title>
      <rect
        x={-width / 2}
        y={-15}
        width={width}
        height={30}
        rx={15}
        className={tier.available === 0 ? 'fill-mute' : TIER_COLOR[section.tier].fill}
      />
      <text textAnchor="middle" y={5.5} className="fill-white text-[16px] font-bold">
        {text}
      </text>
    </g>
  );
}

function Stage() {
  const middle = WIDTH / 2;
  return (
    <g>
      <path
        d={`M${middle - 170} 12H${middle + 170}L${middle + 130} 96H${middle + 34}V128H${middle - 34}V96H${middle - 130}Z`}
        className="fill-ink"
      />
      <text x={middle} y={62} textAnchor="middle" className="fill-white text-[22px] font-bold">
        Stage
      </text>
    </g>
  );
}

interface KeyProps {
  className: string;
  children: string;
  phoneOnly?: boolean;
}

function Key({ className, children, phoneOnly = false }: KeyProps) {
  return (
    <span className={`flex items-center gap-2 ${phoneOnly ? 'sm:hidden' : ''}`}>
      <span className={`size-3.5 rounded-full ${className}`} />
      {children}
    </span>
  );
}
