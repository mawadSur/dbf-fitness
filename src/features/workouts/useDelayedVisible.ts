import { useEffect, useState } from 'react';

/** Long enough that a cached answer never flashes a skeleton (§8). */
export const SKELETON_DELAY_MS = 300;

/**
 * True once `active` has held for `delayMs`.
 *
 * A skeleton that appears instantly makes a 40 ms cache hit look like a load,
 * which reads as jank; one that never appears makes a 3 s load look frozen.
 * Waiting 300 ms gets both right.
 *
 * Going inactive clears it immediately — the wait is only for showing.
 */
export function useDelayedVisible(active: boolean, delayMs: number = SKELETON_DELAY_MS): boolean {
  // Only the timer and the cleanup write this, never the effect body: a
  // synchronous setState in an effect costs an extra render pass every time the
  // load state flips (react-hooks/set-state-in-effect).
  const [elapsed, setElapsed] = useState(false);

  useEffect(() => {
    if (!active) return undefined;
    const timer = setTimeout(() => setElapsed(true), delayMs);
    return () => {
      clearTimeout(timer);
      // Arm the next load again, so a second fetch also gets its 300 ms grace.
      setElapsed(false);
    };
  }, [active, delayMs]);

  return active && elapsed;
}
