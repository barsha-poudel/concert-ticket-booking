import type { EventDetails } from '@tickets/shared';

/** The concerts in the hero, in this order, each with its own footage in public/videos. */
const HEADLINERS = [
  { eventId: 'nepathya-lisbon-2027', clip: 'stage' },
  { eventId: 'albatross-berlin-2027', clip: 'bassist' },
  { eventId: 'kutumba-tokyo-2027', clip: 'acoustic' },
  { eventId: 'cobweb-mumbai-2027', clip: 'silhouette' },
  { eventId: 'cadenza-collective-new-york-2027', clip: 'saxophone' },
  { eventId: '1974-ad-sao-paulo-2027', clip: 'drums' },
  { eventId: 'mukti-and-revival-london-2027', clip: 'solo' },
  { eventId: 'the-edge-band-sydney-2027', clip: 'purple-guitar' },
];

export interface Headliner {
  event: EventDetails;
  clip: string;
}

export function findHeadliners(events: EventDetails[]): Headliner[] {
  return HEADLINERS.flatMap(({ eventId, clip }) => {
    const event = events.find((e) => e.id === eventId);
    return event ? [{ event, clip }] : [];
  });
}
