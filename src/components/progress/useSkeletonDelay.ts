import { useEffect, useState } from 'react';

/** Design system §5: a placeholder only appears if the wait is worth naming. */
export const SKELETON_DELAY_MS = 300;

/**
 * True once `loading` has been true for `delayMs` without interruption.
 *
 * A cached or sub-300ms query would otherwise flash a skeleton and replace it in
 * the same breath, which reads as a glitch; and a screen that shows nothing for
 * 300ms reads as fast. The flag resets the moment loading ends, so a pull-to-
 * refresh of already-loaded data never swaps the content for placeholders.
 */
export function useSkeletonDelay(loading: boolean, delayMs: number = SKELETON_DELAY_MS): boolean {
  const [elapsed, setElapsed] = useState(false);

  useEffect(() => {
    if (!loading) return;
    const timer = setTimeout(() => setElapsed(true), delayMs);
    // The reset lives in the cleanup, not in the effect body: a synchronous
    // setState in the body is a cascading render (and an eslint error), while
    // the cleanup already runs at exactly the moment the wait ends.
    return () => {
      clearTimeout(timer);
      setElapsed(false);
    };
  }, [loading, delayMs]);

  return loading && elapsed;
}
