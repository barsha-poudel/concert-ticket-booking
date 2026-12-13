const usd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  trailingZeroDisplay: 'stripIfInteger',
});
export const formatPrice = (cents: number) => usd.format(cents / 100);

export const formatCount = (value: number) => value.toLocaleString('en-US');

export const plural = (count: number, one: string, many = `${one}s`) =>
  `${formatCount(count)} ${count === 1 ? one : many}`;

const format = (iso: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-GB', options).format(new Date(iso));

export const formatDateTime = (iso: string, timeZone: string) =>
  format(iso, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
  });

export const formatDate = (iso: string, timeZone: string) =>
  format(iso, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone });

export const formatTime = (iso: string, timeZone: string) =>
  format(iso, { hour: '2-digit', minute: '2-digit', timeZone });

export const formatDayTime = (iso: string, timeZone: string) =>
  format(iso, { weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone });

export const dateParts = (iso: string, timeZone: string) => ({
  month: format(iso, { month: 'short', timeZone }),
  day: format(iso, { day: 'numeric', timeZone }),
});

export function formatCountdown(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function formatWait(seconds: number): string {
  if (seconds < 60) return 'less than a minute';
  return `about ${plural(Math.ceil(seconds / 60), 'minute')}`;
}
