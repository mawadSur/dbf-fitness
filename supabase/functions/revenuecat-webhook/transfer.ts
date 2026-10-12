// TRANSFER handling for the revenuecat-webhook Edge Function (pure, Jest-tested in transfer.test.ts).
//
// Under RevenueCat's default restore behaviour ("transfer to the new App User ID"), Restore on a
// second DBF account moves the store purchases to that account and sends ONE event: TRANSFER,
// with transferred_from / transferred_to and no expiration. Ignoring it left the new account
// without a subscriptions row (the paywall timed out on "Almost there") and the old account with
// access until its stored period end.
//
// The event cannot say what each account now holds, so index.ts re-reads every named member from
// the RevenueCat REST API (GET /v1/subscribers/{app_user_id}, server-only secret key) and this
// file turns that snapshot into the same SubscriptionWrite every other event produces:
//   * the entitlement is active        -> active (or canceled when unsubscribed), end = expires_date
//   * not active, the account it LEFT  -> canceled, access ends now
//   * not active, the account it JOINED -> nothing to write (ignored)
//
// Type-only import on purpose: a value import with a `.ts` extension would not type-check under
// the app's tsconfig, and Deno needs the extension.
import type { IgnoredEvent, SubscriptionWrite } from './logic.ts';

/** RevenueCat REST API v1 base (same as delete-account). */
export const REVENUECAT_API_BASE = 'https://api.revenuecat.com/v1';

// Mirrors logic.ts MIN_PERIOD_END_MS / MAX_PERIOD_AHEAD_MS (transfer.test.ts pins the equality).
export const TRANSFER_MIN_PERIOD_END_MS = Date.UTC(2020, 0, 1);
export const TRANSFER_MAX_PERIOD_AHEAD_MS = 800 * 86_400_000;

export type SubscriberRequest = { url: string; init: { method: 'GET'; headers: Record<string, string> } };

/**
 * The "get subscriber" call, or null when the secret API key (REVENUECAT_SECRET_API_KEY) is unset,
 * blank or still a REPLACE_ template — the same rule delete-account applies to the same secret.
 */
export function subscriberRequest(memberId: string, secretKey: string | null | undefined): SubscriberRequest | null {
  const key = secretKey?.trim();
  if (!key || /REPLACE[_-]/i.test(key) || !memberId) return null;
  return {
    url: `${REVENUECAT_API_BASE}/subscribers/${encodeURIComponent(memberId)}`,
    init: { method: 'GET', headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' } },
  };
}

/** One ledger idempotency key per member of a TRANSFER (the ledger key is unique per row). */
export function transferEventId(eventId: string, memberId: string): string {
  return `${eventId.slice(0, 160)}:${memberId}`;
}

type Snapshot = { expiresAtMs: number; unsubscribed: boolean };

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** Our entitlement in a GET /subscribers body, when it is still running; null otherwise. */
export function activeEntitlement(
  body: unknown,
  entitlement: string,
  allowSandbox: string | undefined,
  now: Date
): Snapshot | null {
  const subscriber = record(record(body)?.subscriber);
  const granted = record(record(subscriber?.entitlements)?.[entitlement]);
  if (!granted || typeof granted.expires_date !== 'string') return null;
  const expiresAtMs = Date.parse(granted.expires_date);
  if (!Number.isFinite(expiresAtMs) || expiresAtMs <= now.getTime()) return null;

  const productId = typeof granted.product_identifier === 'string' ? granted.product_identifier : null;
  const subscription = productId ? record(record(subscriber?.subscriptions)?.[productId]) : null;
  if (subscription?.is_sandbox === true && allowSandbox !== 'true') return null;
  return { expiresAtMs, unsubscribed: typeof subscription?.unsubscribe_detected_at === 'string' };
}

export type TransferWriteOptions = {
  now: Date;
  entitlement: string;
  allowSandbox: string | undefined;
  eventAt: string | null;
  direction: 'from' | 'to';
};

/** One member of a TRANSFER, from their freshly read RevenueCat state, to a planned write. */
export function planTransferWrite(
  memberId: string,
  body: unknown,
  options: TransferWriteOptions
): SubscriptionWrite | IgnoredEvent {
  const base = {
    action: 'apply' as const,
    memberId,
    providerRef: memberId,
    amountCents: null,
    currency: null,
    keepPeriodEnd: false,
    eventAt: options.eventAt,
  };
  const snapshot = activeEntitlement(body, options.entitlement, options.allowSandbox, options.now);

  if (snapshot) {
    if (snapshot.expiresAtMs > options.now.getTime() + TRANSFER_MAX_PERIOD_AHEAD_MS
        || snapshot.expiresAtMs < TRANSFER_MIN_PERIOD_END_MS) {
      return { action: 'ignore', reason: 'period_out_of_bounds' };
    }
    return {
      ...base,
      status: snapshot.unsubscribed ? 'canceled' : 'active',
      periodEnd: new Date(snapshot.expiresAtMs).toISOString(),
      // It grants access: same never-backwards / manual-takeover rules as a purchase.
      extendOnly: true,
      cancelAtPeriodEnd: snapshot.unsubscribed,
      endsNow: false,
      note: `revenuecat: TRANSFER (${options.direction}, entitlement active)`,
    };
  }

  if (options.direction === 'to') return { action: 'ignore', reason: 'transfer_not_entitled' };
  return {
    ...base,
    status: 'canceled',
    periodEnd: options.now.toISOString(),
    extendOnly: false,
    cancelAtPeriodEnd: true,
    endsNow: true,
    note: 'revenuecat: TRANSFER (from, purchases moved to another account)',
  };
}
