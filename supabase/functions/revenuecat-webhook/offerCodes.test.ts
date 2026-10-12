// Legacy buyers of the old paid app get one free month through the stores' own codes: Apple
// subscription Offer Codes and Google Play promo codes. Both reach the webhook as ordinary
// subscription events with a $0 first period; these cases pin that they activate access and that
// the ledger row they produce is one apply_revenuecat_event() accepts (amount 0, currency kept).
import { DEFAULT_ENTITLEMENT, MAX_AMOUNT_CENTS, parseWebhookBody, planEvent, toRpcArgs, type SubscriptionWrite } from './logic';

const UID = '11111111-1111-4111-8111-111111111111';
const NOW = new Date('2026-10-12T12:00:00Z');
const FREE_MONTH_ENDS_MS = Date.parse('2026-11-12T12:00:00Z');
const FIRST_PAID_MONTH_ENDS_MS = Date.parse('2026-12-12T12:00:00Z');
const OPTIONS = { now: NOW, entitlement: DEFAULT_ENTITLEMENT, allowSandbox: undefined };

function plan(event: Record<string, unknown>): SubscriptionWrite {
  const parsed = parseWebhookBody({
    api_version: '1.0',
    event: {
      id: 'evt-offer',
      type: 'INITIAL_PURCHASE',
      app_user_id: UID,
      original_app_user_id: UID,
      aliases: [UID],
      original_transaction_id: '2000000999',
      product_id: 'dbf_member_monthly_999',
      expiration_at_ms: FREE_MONTH_ENDS_MS,
      event_timestamp_ms: NOW.getTime(),
      environment: 'PRODUCTION',
      entitlement_ids: ['member'],
      ...event,
    },
  });
  if ('error' in parsed) throw new Error(parsed.error);
  const write = planEvent(parsed, OPTIONS);
  if (write.action !== 'apply') throw new Error(`expected apply, got ${write.action}`);
  return write;
}

/** The ledger checks from 20260921130000 (subscription_events_amount_bounds / currency_format). */
function ledgerAccepts(write: SubscriptionWrite): boolean {
  const amountOk = write.amountCents === null || (write.amountCents >= 0 && write.amountCents <= MAX_AMOUNT_CENTS);
  const currencyOk = write.currency === null || /^[A-Z]{3}$/.test(write.currency);
  return amountOk && currencyOk;
}

describe('store offer codes / promo codes (legacy buyers, 1 month free)', () => {
  it.each([
    ['Apple Offer Code, TRIAL', { store: 'APP_STORE', period_type: 'TRIAL', offer_code: 'LEGACY1MONTH' }],
    ['Apple Offer Code, PROMOTIONAL', { store: 'APP_STORE', period_type: 'PROMOTIONAL', offer_code: 'LEGACY1MONTH' }],
    ['Google Play promo code, free trial', { store: 'PLAY_STORE', period_type: 'TRIAL' }],
  ])('%s at price 0 activates access until the free month ends', (_label, fields) => {
    const write = plan({ ...fields, price_in_purchased_currency: 0, currency: 'USD' });
    expect(write).toMatchObject({
      status: 'active',
      periodEnd: new Date(FREE_MONTH_ENDS_MS).toISOString(),
      extendOnly: true,
      cancelAtPeriodEnd: false,
      endsNow: false,
      memberId: UID,
      // Zero is recorded as zero, not dropped as "no amount".
      amountCents: 0,
      currency: 'USD',
    });
    expect(write.note).toContain(String(fields.period_type));
    expect(ledgerAccepts(write)).toBe(true);
    expect(toRpcArgs('evt-offer', write)).toMatchObject({ p_amount_cents: 0, p_currency: 'USD', p_status: 'active' });
  });

  it('records the redeemed offer code in the ledger note (bounded)', () => {
    expect(plan({ period_type: 'PROMOTIONAL', offer_code: 'LEGACY1MONTH', price_in_purchased_currency: 0, currency: 'USD' }).note).toBe(
      'revenuecat: INITIAL_PURCHASE / PRODUCTION / PROMOTIONAL / offer code LEGACY1MONTH',
    );
    expect(plan({ offer_code: 'X'.repeat(500) }).note.length).toBeLessThan(140);
    expect(plan({ offer_code: 42 }).note).not.toContain('offer code');
  });

  it('a negative zero or a tiny float price still records amount 0', () => {
    expect(plan({ price_in_purchased_currency: -0, currency: 'EUR' })).toMatchObject({ amountCents: 0, currency: 'EUR' });
    expect(plan({ price_in_purchased_currency: 0.001, currency: 'GBP' })).toMatchObject({ amountCents: 0, currency: 'GBP' });
  });

  it('a $0 event without a currency (or a malformed one) still activates; the money fields are just null', () => {
    for (const currency of [undefined, null, 'usd', '']) {
      const write = plan({ period_type: 'TRIAL', price_in_purchased_currency: 0, currency });
      expect(write).toMatchObject({ status: 'active', amountCents: null, currency: null });
      expect(ledgerAccepts(write)).toBe(true);
    }
  });

  it('a free month without an expiration is not applied (same rule as any activation)', () => {
    const parsed = parseWebhookBody({
      event: { id: 'e', type: 'INITIAL_PURCHASE', app_user_id: UID, period_type: 'TRIAL', price_in_purchased_currency: 0 },
    });
    if ('error' in parsed) throw new Error(parsed.error);
    expect(planEvent(parsed, OPTIONS)).toEqual({ action: 'ignore', reason: 'missing_expiration' });
  });

  it('the first paid RENEWAL after the free month extends access and records $9.99', () => {
    const write = plan({
      id: 'evt-renewal',
      type: 'RENEWAL',
      period_type: 'NORMAL',
      expiration_at_ms: FIRST_PAID_MONTH_ENDS_MS,
      event_timestamp_ms: FREE_MONTH_ENDS_MS - 3_600_000,
      price_in_purchased_currency: 9.99,
      currency: 'USD',
    });
    expect(write).toMatchObject({
      status: 'active',
      periodEnd: new Date(FIRST_PAID_MONTH_ENDS_MS).toISOString(),
      extendOnly: true,
      amountCents: 999,
      currency: 'USD',
    });
  });

  it('cancelling during the free month keeps access to its end, then EXPIRATION ends it', () => {
    expect(plan({ type: 'CANCELLATION', cancel_reason: 'UNSUBSCRIBE', period_type: 'TRIAL', price_in_purchased_currency: 0, currency: 'USD' })).toMatchObject({
      status: 'canceled',
      periodEnd: new Date(FREE_MONTH_ENDS_MS).toISOString(),
      cancelAtPeriodEnd: true,
      endsNow: false,
      amountCents: 0,
    });
    expect(plan({ type: 'EXPIRATION', period_type: 'TRIAL' })).toMatchObject({
      status: 'canceled',
      periodEnd: new Date(FREE_MONTH_ENDS_MS).toISOString(),
    });
  });

  it('a sandbox (TestFlight / license tester) redemption does not grant real access', () => {
    const parsed = parseWebhookBody({
      event: {
        id: 'e', type: 'INITIAL_PURCHASE', app_user_id: UID, environment: 'SANDBOX', period_type: 'TRIAL',
        price_in_purchased_currency: 0, currency: 'USD', expiration_at_ms: FREE_MONTH_ENDS_MS,
      },
    });
    if ('error' in parsed) throw new Error(parsed.error);
    expect(planEvent(parsed, OPTIONS)).toEqual({ action: 'ignore', reason: 'sandbox_ignored' });
  });
});
