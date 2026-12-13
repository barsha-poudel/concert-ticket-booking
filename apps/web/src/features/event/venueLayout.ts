import type { TicketSummary, TierCode } from '@tickets/shared';

/** Places every ticket on curved rows around the stage. Pure geometry, no React. */
export interface Spot {
  ticket: TicketSummary;
  x: number;
  y: number;
}

export interface Section {
  tier: TierCode;
  spots: Spot[];
  dotRadius: number;
  /** Outline of the section, and where its price tag goes. */
  outline: string;
  tag: { x: number; y: number };
}

export const WIDTH = 860;
const CENTER = { x: WIDTH / 2, y: 30 };

interface Ring {
  tier: TierCode;
  start: number;
  /** Distance between neighbours in a row, and between rows. */
  pitch: number;
  /** Half of the opening angle, in degrees. */
  spread: number;
}

export function layOutVenue(tickets: TicketSummary[]): { sections: Section[]; height: number } {
  const byTier = (tier: TierCode) => tickets.filter((ticket) => ticket.tier === tier);
  const floor = byTier('GA');
  // Smaller crowds get more space each, so a club and an arena both fill the floor.
  const floorPitch = Math.min(22, Math.max(12.5, Math.sqrt(105_000 / Math.max(floor.length, 1))));

  const front = layOutRing(
    { tier: 'FRONT_ROW', start: 168, pitch: 13, spread: 68 },
    byTier('FRONT_ROW'),
  );
  const ga = layOutRing(
    { tier: 'GA', start: front.end + 38, pitch: floorPitch, spread: 64 },
    floor,
  );
  const vip = layOutRing({ tier: 'VIP', start: ga.end + 46, pitch: 27, spread: 40 }, byTier('VIP'));
  return {
    // Back to front, so no section is drawn over the label of the one before it.
    sections: [vip.section, ga.section, front.section],
    height: CENTER.y + vip.end + 28,
  };
}

function layOutRing({ tier, start, pitch, spread }: Ring, tickets: TicketSummary[]) {
  const spots: Spot[] = [];
  let widest = 0;
  let radius = start;
  let placed = 0;
  while (placed < tickets.length) {
    const perRow = Math.floor((radius * toRadians(spread * 2)) / pitch) + 1;
    const row = tickets.slice(placed, placed + perRow);
    const step = pitch / radius;
    // Low numbers are sold first, so they get the best places: the middle of the row.
    const angles = row
      .map((_, i) => (i - (row.length - 1) / 2) * step)
      .sort((a, b) => Math.abs(a) - Math.abs(b));
    widest = Math.max(widest, Math.abs(angles.at(-1) ?? 0));
    row.forEach((ticket, i) => {
      spots.push({ ticket, ...pointAt(radius, angles[i] ?? 0) });
    });
    placed += row.length;
    radius += pitch;
  }
  const lastRadius = Math.max(start, radius - pitch);
  const padding = pitch * 0.6 + 5;
  return {
    end: lastRadius + padding,
    section: {
      tier,
      spots,
      dotRadius: pitch * 0.36,
      outline: ringOutline(start - padding, lastRadius + padding, widest + padding / start),
      // Just below the outline, so it covers no tickets.
      tag: pointAt(lastRadius + padding + 8, 0),
    },
  };
}

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/** Angle 0 points straight away from the stage. */
function pointAt(radius: number, angle: number) {
  return { x: CENTER.x + radius * Math.sin(angle), y: CENTER.y + radius * Math.cos(angle) };
}

function ringOutline(inner: number, outer: number, angle: number): string {
  const at = (radius: number, a: number) => {
    const { x, y } = pointAt(radius, a);
    return `${x.toFixed(1)} ${y.toFixed(1)}`;
  };
  return [
    `M${at(inner, -angle)}`,
    `A${inner} ${inner} 0 0 0 ${at(inner, angle)}`,
    `L${at(outer, angle)}`,
    `A${outer} ${outer} 0 0 1 ${at(outer, -angle)}`,
    'Z',
  ].join('');
}
