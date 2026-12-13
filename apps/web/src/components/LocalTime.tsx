import type { EventDetails } from '@tickets/shared';
import { placeName, timeZoneOf } from '../lib/country.ts';
import { formatDateTime, formatDayTime } from '../lib/format.ts';
import { useUser } from '../lib/user.tsx';

/** When the concert starts for the buyer. Nothing if that is the same as at the venue. */
export function LocalTime({ event, short = false }: { event: EventDetails; short?: boolean }) {
  const { country } = useUser();
  if (!country) return null;
  const timeZone = timeZoneOf(country);
  const local = formatDateTime(event.startsAt, timeZone);
  if (local === formatDateTime(event.startsAt, event.timeZone)) return null;
  return short ? (
    <>
      , {formatDayTime(event.startsAt, timeZone)} in {country.name}
    </>
  ) : (
    <>
      {local} in {placeName(country)}
    </>
  );
}
