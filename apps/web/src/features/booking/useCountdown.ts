import { useEffect, useState } from 'react';

/**
 * Counts down from a number of seconds the server gave us. It uses elapsed time only, so it is
 * right even when the clock or time zone of the buyer's device is wrong.
 */
export function useCountdown(secondsLeft: number, receivedAt: number): number {
  const remaining = () => Math.max(0, Math.ceil(secondsLeft - (Date.now() - receivedAt) / 1000));
  const [, tick] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(timer);
  }, []);
  return remaining();
}
