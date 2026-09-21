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
 * Shared by the community and live-class screens; a candidate for promotion into
 * `src/components/ui` (see the report's uiRequests).
 */
export function useDelayedVisible(active: boolean, delayMs: number = SKELETON_DELAY_MS): boolean {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!active) {
      setVisible(false);
      return;
    }
    const timer = setTimeout(() => setVisible(true), delayMs);
    return () => clearTimeout(timer);
  }, [active, delayMs]);

  return visible;
}
