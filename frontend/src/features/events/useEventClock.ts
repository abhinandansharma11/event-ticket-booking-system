import { useEffect, useState } from 'react';

const MAX_TIMER_DELAY = 2 ** 31 - 1;

/** Rechecks availability at each visible start time, even if the page is left open. */
export function useEventClock(events: readonly { dateTime: string }[]) {
  const [now, setNow] = useState(Date.now);
  const next = events.reduce((nearest, event) => {
    const startsAt = Date.parse(event.dateTime);
    return startsAt > now ? Math.min(nearest, startsAt) : nearest;
  }, Infinity);

  useEffect(() => {
    if (!Number.isFinite(next)) return;
    const delay = Math.min(MAX_TIMER_DELAY, Math.max(0, next - Date.now()));
    const timer = setTimeout(() => setNow(Date.now()), delay);
    return () => clearTimeout(timer);
  }, [next, now]);

  return now;
}
