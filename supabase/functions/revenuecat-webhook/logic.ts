// Pure request/decision logic for the revenuecat-webhook Edge Function.
//
// No imports and no Deno/Node globals, so Jest runs this file unchanged (see logic.test.ts) and
// index.ts stays a thin Deno/Supabase wiring layer. Everything that decides WHETHER a RevenueCat
// event changes a subscription, and WHAT it changes it to, lives here; the write itself is one
// atomic call to public.apply_revenuecat_event() (20261012100000_revenuecat_webhook.sql), which
// also owns the rules that need the existing row (idempotency, member check, manual-period guard,
// out-of-order events).
//
// What this function is NOT: the entitlement decision. Live access is still computed only by
// public.subscription_state_row() from public.subscriptions. This file only translates a store
// event into the row that state machine reads. The client never grants access from RevenueCat
// customerInfo alone.

/** RevenueCat payloads are a few KiB. 64 KiB refuses padding without ever rejecting a real event. */
export const MAX_BODY_BYTES = 65_536;

/** The entitlement identifier configured in RevenueCat; overridable with REVENUECAT_ENTITLEMENT. */
export const DEFAULT_ENTITLEMENT = 'member';

/**
 * Sanity bounds for a period end coming from a store. Mirrors the spirit of admin_mark_paid's
 * period_out_of_bounds (2020-01-01 .. now + 400 days), widened to fit an annual plan plus a store
 * extension. Anything outside is a malformed or hostile event, not a subscription.
 */
export const MIN_PERIOD_END_MS = Date.UTC(2020, 0, 1);
export const MAX_PERIOD_AHEAD_MS = 800 * 86_400_000;

/** subscription_events_amount_bounds (20260921130000). */
export const MAX_AMOUNT_CENTS = 100_000_000;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CURRENCY_RE = /^[A-Z]{3}$/;

export type Rejection = { status: number; error: string };

/** Event types that (re)start or prolong paid access. */
export const ACTIVATING_TYPES = [
  'INITIAL_PURCHASE',
  'RENEWAL',
  'PRODUCT_CHANGE',
  'UNCANCELLATION',
  'SUBSCRIPTION_EXTENDED',
  'TEMPORARY_ENTITLEMENT_GRANT',
] as const;

/** cancel_reason values that mean the money went back: access ends NOW, not at period end. */
export const REFUND_CANCEL_REASONS = ['CUSTOMER_SUPPORT'] as const;

/**
 * Constant-time string comparison (no early exit, length folded into the result), so response
 * timing does not reveal how much of a guessed secret was right. Pure JS on purpose: the Edge
 * runtime has no node:crypto.timingSafeEqual without a Node shim, and this must run under Jest.
 */
export function timingSafeEqual(a: string, b: string): boolean {
  const length = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < length; i += 1) {
    // charCodeAt past the end is NaN; `| 0` turns it into 0 so the loop never branches.
    diff |= (a.charCodeAt(i) | 0) ^ (b.charCodeAt(i) | 0);
  }
  return diff === 0;
}

/**
 * Method/credential gate. RevenueCat sends the dashboard-configured "Authorization header value"
 * verbatim, so the whole header must equal REVENUECAT_WEBHOOK_AUTH (whatever form it takes, e.g.
 * `Bearer <random>`). An unset secret is a misconfigured deployment, not an open door: 500. Neither
 * the expected nor the supplied value is ever returned or logged.
 */
export function rejectInvocation(
  method: string,
  authorizationHeader: string | null,
  expectedSecret: string | undefined
): Rejection | null {
  if (method !== 'POST') return { status: 405, error: 'method_not_allowed' };
  if (!expectedSecret) return { status: 500, error: 'server_misconfigured' };
  if (!authorizationHeader || !timingSafeEqual(authorizationHeader, expectedSecret)) {
    return { status: 401, error: 'unauthorized' };
  }
  return null;
}

/** Same shape as delete-account: Content-Length first, then the bytes actually read. */
export function isBodyTooLarge(declared: string | null, observed?: number): boolean {
  if (typeof observed === 'number' && observed > MAX_BODY_BYTES) return true;
  if (declared === null) return false;
  const length = Number(declared);
  if (!Number.isFinite(length) || length < 0) return false;
  return length > MAX_BODY_BYTES;
}

/** The fields of a RevenueCat webhook v1 `event` this function reads, normalised. */
export type RevenueCatEvent = {
  id: string;
  type: string;
  appUserId: string | null;
  originalAppUserId: string | null;
  aliases: string[];
  originalTransactionId: string | null;
  expirationAtMs: number | null;
  eventTimestampMs: number | null;
  periodType: string | null;
  environment: string | null;
  price: number | null;
  currency: string | null;
  store: string | null;
  /** null when the payload carried no entitlement list at all (not the same as an empty one). */
  entitlementIds: string[] | null;
  cancelReason: string | null;
  /**
   * The store offer code the customer redeemed (Apple subscription Offer Code / Play promo), or
   * null. Ledger note only: an offer code is still an ordinary store purchase, priced 0.
   */
  offerCode: string | null;
  /** TRANSFER only: the app user ids the purchases moved away from / to. */
  transferredFrom: string[];
  transferredTo: string[];
};

function str(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function strList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string' && v.length > 0) : [];
}

/**
 * The untrusted body, reduced to a normalised event. `{ "api_version": "1.0", "event": {...} }`;
 * an event must carry at least an id (the idempotency key) and a type. Everything else is
 * optional here and checked by planEvent, so an unknown-but-well-formed event is acknowledged
 * rather than bounced into RevenueCat's retry queue.
 */
export function parseWebhookBody(body: unknown): RevenueCatEvent | Rejection {
  const record = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : null;
  const raw = record && typeof record.event === 'object' && record.event !== null
    ? (record.event as Record<string, unknown>)
    : null;
  if (!raw) return { status: 400, error: 'invalid_payload' };

  const id = str(raw.id);
  const type = str(raw.type);
  if (!id || !type || id.length > 200 || type.length > 64) return { status: 400, error: 'invalid_payload' };

  const entitlementIds = Array.isArray(raw.entitlement_ids)
    ? strList(raw.entitlement_ids)
    : str(raw.entitlement_id)
      ? [raw.entitlement_id as string]
      : null;

  return {
    id,
    type: type.toUpperCase(),
    appUserId: str(raw.app_user_id),
    originalAppUserId: str(raw.original_app_user_id),
    aliases: strList(raw.aliases),
    originalTransactionId: str(raw.original_transaction_id),
    expirationAtMs: num(raw.expiration_at_ms),
    eventTimestampMs: num(raw.event_timestamp_ms),
    periodType: str(raw.period_type),
    environment: str(raw.environment),
    price: num(raw.price_in_purchased_currency),
    currency: str(raw.currency),
    store: str(raw.store),
    entitlementIds,
    cancelReason: str(raw.cancel_reason),
    offerCode: str(raw.offer_code)?.slice(0, 64) ?? null,
    transferredFrom: strList(raw.transferred_from),
    transferredTo: strList(raw.transferred_to),
  };
}

/**
 * The Supabase user id this event is about. The app calls Purchases.logIn(user.id), so
 * app_user_id IS the auth uid. Before logIn completes RevenueCat may report an anonymous id
 * (`$RCAnonymousID:…`) with the real uid in original_app_user_id / aliases, so those are the
 * fallback, in that order. Anything that is not a uuid can never be a profiles.id; the database
 * still decides whether the uuid is an existing member.
 */
export function resolveMemberId(event: RevenueCatEvent): string | null {
  if (event.appUserId && UUID_RE.test(event.appUserId)) return event.appUserId.toLowerCase();
  const fallback = [event.originalAppUserId, ...event.aliases].find(
    (candidate): candidate is string => typeof candidate === 'string' && UUID_RE.test(candidate)
  );
  return fallback ? fallback.toLowerCase() : null;
}

/** Only events for OUR entitlement act. An absent list (older payloads, TEST) does not filter. */
export function entitlementMatches(event: RevenueCatEvent, entitlement: string): boolean {
  return event.entitlementIds === null || event.entitlementIds.includes(entitlement);
}

/**
 * Sandbox purchases (TestFlight, Xcode, Play license testers, App Review) must not grant real
 * access unless the deployment opts in with REVENUECAT_ALLOW_SANDBOX='true' (dev/preview
 * projects). Exact string on purpose: '1' / 'yes' / 'TRUE' do not open it.
 */
export function isSandboxBlocked(event: RevenueCatEvent, allowSandbox: string | undefined): boolean {
  return event.environment === 'SANDBOX' && allowSandbox !== 'true';
}

/** price_in_purchased_currency -> integer hundredths, only with a valid ISO-4217-shaped code. */
export function toAmount(
  price: number | null,
  currency: string | null
): { amountCents: number | null; currency: string | null } {
  if (currency === null || !CURRENCY_RE.test(currency)) return { amountCents: null, currency: null };
  if (price === null) return { amountCents: null, currency };
  // Refund events carry a negative price; the ledger stores magnitudes (amount_bounds >= 0) and
  // the note says it was a refund.
  const cents = Math.round(Math.abs(price) * 100);
  return { amountCents: cents <= MAX_AMOUNT_CENTS ? cents : null, currency };
}

export type SubscriptionWrite = {
  action: 'apply';
  memberId: string;
  status: 'active' | 'past_due' | 'canceled';
  /** ISO timestamp, or null with keepPeriodEnd = true (BILLING_ISSUE on an existing row). */
  periodEnd: string | null;
  /** Keep the existing row's current_period_end when there is one (periodEnd is the fallback). */
  keepPeriodEnd: boolean;
  /** An activating event: never move current_period_end backwards (events arriving out of order). */
  extendOnly: boolean;
  cancelAtPeriodEnd: boolean;
  /**
   * When RevenueCat says the event happened (event_timestamp_ms), or null. The SQL ignores, as
   * 'stale', an event older than the newest one already applied to the row (retries arrive late).
   */
  eventAt: string | null;
  /** The event deliberately ends access now (refund, transfer away), so shortening is intended. */
  endsNow: boolean;
  providerRef: string;
  amountCents: number | null;
  currency: string | null;
  note: string;
};

export type IgnoredEvent = { action: 'ignore'; reason: string };

/**
 * TRANSFER: RevenueCat moved the store purchases between app user ids (Restore on another DBF
 * account). The event carries no expiration, so index.ts re-reads each member from the RevenueCat
 * REST API and writes what it finds (see transfer.ts).
 */
export type TransferPlan = {
  action: 'transfer';
  /** 'from' accounts lose what moved away; 'to' accounts gain it. A uuid in both lists is 'to'. */
  members: { memberId: string; direction: 'from' | 'to' }[];
  eventAt: string | null;
};

/** At most this many accounts are re-read for one TRANSFER (a real one names one or two). */
export const MAX_TRANSFER_MEMBERS = 10;

export type PlanOptions = {
  now: Date;
  entitlement: string;
  allowSandbox: string | undefined;
};

function periodEndIso(ms: number | null, now: Date): string | null {
  if (ms === null) return null;
  if (ms < MIN_PERIOD_END_MS || ms > now.getTime() + MAX_PERIOD_AHEAD_MS) return null;
  return new Date(ms).toISOString();
}

/** event_timestamp_ms as ISO; null when absent or implausible (more than a day in the future). */
export function eventAtIso(ms: number | null, now: Date): string | null {
  if (ms === null || ms < MIN_PERIOD_END_MS || ms > now.getTime() + 86_400_000) return null;
  return new Date(ms).toISOString();
}

/** Every uuid named in a TRANSFER, lower-cased, de-duplicated ('to' wins), capped. */
export function transferMembers(event: RevenueCatEvent): TransferPlan['members'] {
  const uuids = (ids: string[]) => ids.filter((id) => UUID_RE.test(id)).map((id) => id.toLowerCase());
  const to = new Set(uuids(event.transferredTo));
  const from = new Set(uuids(event.transferredFrom).filter((id) => !to.has(id)));
  return [
    ...[...to].map((memberId) => ({ memberId, direction: 'to' as const })),
    ...[...from].map((memberId) => ({ memberId, direction: 'from' as const })),
  ].slice(0, MAX_TRANSFER_MEMBERS);
}

/**
 * The mapping table: RevenueCat event -> the intended public.subscriptions write.
 *
 *   INITIAL_PURCHASE, RENEWAL, PRODUCT_CHANGE, UNCANCELLATION,
 *   SUBSCRIPTION_EXTENDED, TEMPORARY_ENTITLEMENT_GRANT
 *                     -> active, end = expiration, cancel_at_period_end false (end never moves back)
 *   CANCELLATION      -> canceled, cancel_at_period_end true; keeps access to the period end and
 *                        gets NO grace (the state machine's rule for 'canceled').
 *                        cancel_reason CUSTOMER_SUPPORT (a refund) -> canceled, end = now.
 *                        cancel_reason BILLING_ERROR -> past_due, see below.
 *   BILLING_ISSUE     -> past_due, existing period end kept, so the 10-day grace applies.
 *   EXPIRATION        -> canceled, end = expiration.
 *   TRANSFER          -> every uuid in transferred_from / transferred_to is re-read from
 *                        RevenueCat and written as it stands now (transfer.ts).
 *   anything else     -> acknowledged, no change (TEST, SUBSCRIBER_ALIAS,
 *                        NON_RENEWING_PURCHASE, INVOICE_ISSUANCE, …).
 *
 * Free months are ordinary activating events. A legacy buyer's Apple Offer Code arrives as
 * INITIAL_PURCHASE with period_type TRIAL or PROMOTIONAL and price 0 (then RENEWAL at the full
 * price); a Google Play promo code for the subscription arrives as INITIAL_PURCHASE with a
 * free-trial period_type TRIAL. Nothing here branches on period_type or price: access comes from
 * the expiration, and the ledger records amount 0 with the currency (amount_bounds allows 0).
 *
 * Every write carries event_timestamp_ms, so a late retry of an older event cannot undo a newer
 * one (apply_revenuecat_event answers 'stale').
 *
 * BILLING_ERROR is the one deliberate deviation from "CANCELLATION -> canceled": RevenueCat sends
 * a CANCELLATION with that reason alongside BILLING_ISSUE when a renewal charge fails. Treating it
 * as 'canceled' would strip the late payer's grace period, which the product rule forbids.
 */
export function planEvent(
  event: RevenueCatEvent,
  options: PlanOptions
): SubscriptionWrite | TransferPlan | IgnoredEvent {
  const isActivating = (ACTIVATING_TYPES as readonly string[]).includes(event.type);
  const isTransfer = event.type === 'TRANSFER';
  const handled = isActivating || isTransfer || ['CANCELLATION', 'BILLING_ISSUE', 'EXPIRATION'].includes(event.type);
  if (!handled) return { action: 'ignore', reason: 'event_type_not_handled' };

  if (isSandboxBlocked(event, options.allowSandbox)) return { action: 'ignore', reason: 'sandbox_ignored' };
  if (!entitlementMatches(event, options.entitlement)) return { action: 'ignore', reason: 'other_entitlement' };

  const eventAt = eventAtIso(event.eventTimestampMs, options.now);
  if (isTransfer) {
    const members = transferMembers(event);
    return members.length > 0
      ? { action: 'transfer', members, eventAt }
      : { action: 'ignore', reason: 'app_user_id_not_a_uuid' };
  }

  const memberId = resolveMemberId(event);
  if (!memberId) return { action: 'ignore', reason: 'app_user_id_not_a_uuid' };

  const expiration = periodEndIso(event.expirationAtMs, options.now);
  if (event.expirationAtMs !== null && expiration === null) {
    return { action: 'ignore', reason: 'period_out_of_bounds' };
  }

  const { amountCents, currency } = toAmount(event.price, event.currency);
  const label = [
    event.type,
    event.cancelReason,
    event.store,
    event.environment,
    event.periodType,
    event.offerCode ? `offer code ${event.offerCode}` : null,
  ]
    .filter((part): part is string => part !== null)
    .join(' / ');
  const base = {
    action: 'apply' as const,
    memberId,
    providerRef: event.originalTransactionId ?? event.appUserId ?? memberId,
    amountCents,
    currency,
    eventAt,
    endsNow: false,
  };

  if (isActivating) {
    if (!expiration) return { action: 'ignore', reason: 'missing_expiration' };
    return {
      ...base,
      status: 'active',
      periodEnd: expiration,
      keepPeriodEnd: false,
      extendOnly: true,
      cancelAtPeriodEnd: false,
      note: `revenuecat: ${label}`,
    };
  }

  if (event.type === 'BILLING_ISSUE' || (event.type === 'CANCELLATION' && event.cancelReason === 'BILLING_ERROR')) {
    return {
      ...base,
      status: 'past_due',
      periodEnd: expiration,
      keepPeriodEnd: true,
      extendOnly: false,
      cancelAtPeriodEnd: false,
      note: `revenuecat: ${label}`,
    };
  }

  if (event.type === 'CANCELLATION') {
    const refunded = event.cancelReason !== null
      && (REFUND_CANCEL_REASONS as readonly string[]).includes(event.cancelReason);
    if (refunded) {
      return {
        ...base,
        status: 'canceled',
        periodEnd: options.now.toISOString(),
        keepPeriodEnd: false,
        extendOnly: false,
        cancelAtPeriodEnd: true,
        endsNow: true,
        note: `revenuecat: ${label} (refund, access ended)`,
      };
    }
    return {
      ...base,
      status: 'canceled',
      periodEnd: expiration,
      // No expiration on the event: leave the paid period exactly where it is.
      keepPeriodEnd: expiration === null,
      extendOnly: false,
      cancelAtPeriodEnd: true,
      note: `revenuecat: ${label}`,
    };
  }

  // EXPIRATION
  return {
    ...base,
    status: 'canceled',
    periodEnd: expiration ?? options.now.toISOString(),
    keepPeriodEnd: false,
    extendOnly: false,
    cancelAtPeriodEnd: true,
    note: `revenuecat: ${label}`,
  };
}

/** The named parameters of public.apply_revenuecat_event(), built from a planned write. */
export function toRpcArgs(eventId: string, write: SubscriptionWrite): Record<string, unknown> {
  return {
    p_event_id: eventId,
    p_member: write.memberId,
    p_status: write.status,
    p_period_end: write.periodEnd,
    p_keep_period_end: write.keepPeriodEnd,
    p_extend_only: write.extendOnly,
    p_cancel_at_period_end: write.cancelAtPeriodEnd,
    p_provider_ref: write.providerRef.slice(0, 200),
    p_amount_cents: write.amountCents,
    p_currency: write.currency,
    p_note: write.note.slice(0, 2000),
    p_event_at: write.eventAt,
    p_ends_now: write.endsNow,
  };
}

/** An error message safe for the shared function log: uuids masked, truncated. */
export function safeErrorMessage(error: unknown): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : error && typeof error === 'object' && typeof (error as { message?: unknown }).message === 'string'
          ? (error as { message: string }).message
          : 'unknown error';
  return raw.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '[uid]').slice(0, 200);
}
