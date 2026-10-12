import { useCallback, useEffect, useState } from 'react';

import { RESEND_COOLDOWN_SECONDS } from './emailCode';

export type ResendCooldown = {
  /** Whole seconds left; 0 when "Resend code" may be pressed. */
  remaining: number;
  /** Start (or restart) the countdown, e.g. after a code was sent or the server said "wait 37s". */
  start: (seconds?: number) => void;
};

/**
 * The "Resend code in 42s" countdown.
 *
 * Wall-clock based (a deadline, not a decrementing counter) because the person will leave the
 * app to read the email: JS timers pause in the background on iOS, and a counter would come back
 * showing the time it had when they left. The 1s tick only repaints the label.
 */
export function useResendCooldown(
  defaultSeconds: number = RESEND_COOLDOWN_SECONDS,
  startActive = false
): ResendCooldown {
  const [deadline, setDeadline] = useState<number | null>(() =>
    startActive ? Date.now() + defaultSeconds * 1000 : null
  );
  const [now, setNow] = useState(() => Date.now());

  const remaining = deadline == null ? 0 : Math.max(0, Math.ceil((deadline - now) / 1000));

  useEffect(() => {
    if (remaining === 0) return;
    const timer = setTimeout(() => setNow(Date.now()), 1000);
    return () => clearTimeout(timer);
  }, [remaining, now]);

  const start = useCallback(
    (seconds?: number) => {
      const at = Date.now();
      setNow(at);
      setDeadline(at + (seconds ?? defaultSeconds) * 1000);
    },
    [defaultSeconds]
  );

  return { remaining, start };
}

/** Button label for the resend control. */
export function resendLabel(remaining: number): string {
  return remaining > 0 ? `Resend code in ${remaining}s` : 'Resend code';
}
