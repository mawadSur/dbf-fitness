import { useEffect, useState } from 'react';

/** A fetch that answers faster than this never gets a placeholder (design system §5). */
export const SKELETON_DELAY_MS = 300;

/**
 * True once `active` has been true for `delayMs` without interruption.
 *
 * Loading placeholders exist to stop a screen looking broken, not to flash on a
 * cached 40 ms response — so the skeleton waits, and a fast answer renders the
 * real content with no intermediate frame.
 *
 * The elapsed flag is only ever RAISED by the timer and lowered when the effect
 * is torn down, and the result is `active && elapsed`: no state is written while
 * the hook is rendering an inactive period, which is what keeps this free of
 * cascading renders.
 *
 * Shared by the community and live-class screens; a candidate for promotion into
 * `src/components/ui` (see the report's uiRequests).
 */
export function useDelayedVisible(active: boolean, delayMs: number = SKELETON_DELAY_MS): boolean {
  const [elapsed, setElapsed] = useState(false);

  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => setElapsed(true), delayMs);
    return () => {
      clearTimeout(timer);
      setElapsed(false);
    };
  }, [active, delayMs]);

  return active && elapsed;
}
