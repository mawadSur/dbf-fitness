// After a purchase or restore, the store has charged but the app still has no access: access is
// decided server-side from public.subscriptions, which the RevenueCat webhook writes. This polls
// that server answer for a short while instead of trusting the client-side receipt.
import type { SubscriptionInfo } from './state';

export const ACTIVATION_TIMEOUT_MS = 30_000;
export const ACTIVATION_INTERVAL_MS = 2_000;

/**
 * Whether the server now says the purchase took effect. `grace` deliberately does NOT count: a
 * member renewing from grace already reads as grace, so it would "activate" before the webhook.
 */
export function isActivated(info: SubscriptionInfo | null | undefined): boolean {
  return info?.state === 'active' || info?.state === 'staff';
}

export type ActivationOptions = {
  fetchState: () => Promise<SubscriptionInfo>;
  intervalMs?: number;
  timeoutMs?: number;
  /** Stop early (the screen unmounted). */
  isCancelled?: () => boolean;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
};

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Re-reads the server subscription state until it is active, the deadline passes, or the caller
 * cancels. Resolves the activating state, or null on timeout / cancel. A failed read is retried,
 * not fatal: the network blips right after a store sheet closes are common.
 */
export async function pollUntilActivated({
  fetchState,
  intervalMs = ACTIVATION_INTERVAL_MS,
  timeoutMs = ACTIVATION_TIMEOUT_MS,
  isCancelled = () => false,
  sleep = defaultSleep,
  now = Date.now,
}: ActivationOptions): Promise<SubscriptionInfo | null> {
  const deadline = now() + timeoutMs;
  for (;;) {
    if (isCancelled()) return null;
    try {
      const info = await fetchState();
      if (isActivated(info)) return info;
    } catch {
      // Retried on the next tick.
    }
    if (isCancelled() || now() + intervalMs > deadline) return null;
    await sleep(intervalMs);
  }
}
