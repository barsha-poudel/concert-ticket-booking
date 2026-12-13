import type { TierCode } from '@tickets/shared';

/** Full class names, because Tailwind only generates classes it can find in the source. */
export const TIER_COLOR: Record<TierCode, { bg: string; fill: string; stroke: string }> = {
  VIP: { bg: 'bg-vip', fill: 'fill-vip', stroke: 'stroke-vip' },
  FRONT_ROW: { bg: 'bg-front', fill: 'fill-front', stroke: 'stroke-front' },
  GA: { bg: 'bg-ga', fill: 'fill-ga', stroke: 'stroke-ga' },
};

export const TIER_NAME: Record<TierCode, string> = {
  VIP: 'VIP',
  FRONT_ROW: 'Front Row',
  GA: 'General Admission',
};

export function tierOfLabel(label: string): TierCode {
  if (label.startsWith('VIP')) return 'VIP';
  return label.startsWith('FR') ? 'FRONT_ROW' : 'GA';
}
