// A code redeemed from the emailed link BEFORE the legacy buyer signs in reaches RevenueCat as an
// anonymous user. These cases pin that path end to end in the pure code: the anonymous
// INITIAL_PURCHASE and the later SUBSCRIBER_ALIAS write nothing, and the member's own resync
// (revenuecat-sync, after logIn) writes the free month from RevenueCat's subscriber record.
import { DEFAULT_ENTITLEMENT, parseWebhookBody, planEvent, toRpcArgs, type SubscriptionWrite } from './logic';
import { planResyncWrite, resyncEventId } from './transfer';

const UID = '11111111-1111-4111-8111-111111111111';
const ANON = '$RCAnonymousID:8f2c0b7e5a7d4c3f9e1b2a3c4d5e6f70';
const NOW = new Date('2026-10-12T12:00:00Z');
const FREE_MONTH_ENDS = '2026-11-12T12:00:00Z';
const OPTIONS = { now: NOW, entitlement: DEFAULT_ENTITLEMENT, allowSandbox: undefined };

function webhook(event: Record<string, unknown>) {
  const parsed = parseWebhookBody({
    api_version: '1.0',
    event: {
      id: 'evt-anon',
      app_user_id: ANON,
      original_app_user_id: ANON,
      aliases: [ANON],
      event_timestamp_ms: NOW.getTime(),
      environment: 'PRODUCTION',
      entitlement_ids: ['member'],
      ...event,
    },
  });
  if ('error' in parsed) throw new Error(parsed.error);
  return planEvent(parsed, OPTIONS);
}

function subscriber(over: { expires?: string; sandbox?: boolean; unsubscribed?: boolean; entitlement?: string } = {}) {
  const expires = over.expires ?? FREE_MONTH_ENDS;
  return {
    subscriber: {
      original_app_user_id: ANON,
      entitlements: {
        [over.entitlement ?? 'member']: { expires_date: expires, product_identifier: 'dbf_member_monthly_999' },
      },
      subscriptions: {
        dbf_member_monthly_999: {
          expires_date: expires,
          period_type: 'trial',
          is_sandbox: over.sandbox ?? false,
          unsubscribe_detected_at: over.unsubscribed ? '2026-10-12T11:00:00Z' : null,
        },
      },
    },
  };
}

function applied(write: ReturnType<typeof planResyncWrite>): SubscriptionWrite {
  if (write.action !== 'apply') throw new Error(`expected apply, got ${write.action}`);
  return write;
}

describe('offer code redeemed from the link before sign-in', () => {
  it('the anonymous INITIAL_PURCHASE names no member and is ignored', () => {
    expect(
      webhook({
        type: 'INITIAL_PURCHASE',
        store: 'APP_STORE',
        period_type: 'TRIAL',
        offer_code: 'LEGACY1MONTH',
        price_in_purchased_currency: 0,
        currency: 'USD',
        expiration_at_ms: Date.parse(FREE_MONTH_ENDS),
      })
    ).toEqual({ action: 'ignore', reason: 'app_user_id_not_a_uuid' });
  });

  it('the alias that logIn(uid) produces is acknowledged without a write', () => {
    expect(webhook({ type: 'SUBSCRIBER_ALIAS', app_user_id: UID, aliases: [ANON, UID] })).toEqual({
      action: 'ignore',
      reason: 'event_type_not_handled',
    });
  });

  it("the member's resync writes the free month from RevenueCat's record", () => {
    const write = applied(planResyncWrite(UID, subscriber(), OPTIONS));
    expect(write).toMatchObject({
      memberId: UID,
      status: 'active',
      periodEnd: new Date(FREE_MONTH_ENDS).toISOString(),
      extendOnly: true,
      endsNow: false,
      cancelAtPeriodEnd: false,
      // Not an event: it must never make a later real webhook 'stale'.
      eventAt: null,
      note: 'revenuecat: RESYNC (entitlement active)',
    });
    const args = toRpcArgs(resyncEventId(write), write);
    expect(args.p_event_id).toBe(`resync:${UID}:${new Date(FREE_MONTH_ENDS).toISOString()}:active`);
    expect((args.p_event_id as string).length).toBeLessThanOrEqual(200);
  });

  it('a repeated resync of an unchanged subscription has the same ledger key (duplicate, no write)', () => {
    const first = applied(planResyncWrite(UID, subscriber(), OPTIONS));
    const again = applied(planResyncWrite(UID, subscriber(), { ...OPTIONS, now: new Date('2026-10-12T12:05:00Z') }));
    expect(resyncEventId(again)).toBe(resyncEventId(first));
  });

  it('a new period (the first paid renewal) is a new ledger key', () => {
    const first = applied(planResyncWrite(UID, subscriber(), OPTIONS));
    const renewed = applied(planResyncWrite(UID, subscriber({ expires: '2026-12-12T12:00:00Z' }), OPTIONS));
    expect(resyncEventId(renewed)).not.toBe(resyncEventId(first));
  });

  it('auto-renew turned off: still access to the period end, flagged canceled', () => {
    expect(applied(planResyncWrite(UID, subscriber({ unsubscribed: true }), OPTIONS))).toMatchObject({
      status: 'canceled',
      cancelAtPeriodEnd: true,
      endsNow: false,
      extendOnly: true,
      note: 'revenuecat: RESYNC (entitlement active, unsubscribed)',
    });
  });

  it.each([
    ['no running entitlement', subscriber({ expires: '2026-10-01T00:00:00Z' }), 'not_entitled'],
    ['another entitlement only', subscriber({ entitlement: 'other' }), 'not_entitled'],
    ['a sandbox purchase in production', subscriber({ sandbox: true }), 'not_entitled'],
    ['an empty body', {}, 'not_entitled'],
    ['a period far in the future', subscriber({ expires: '2030-01-01T00:00:00Z' }), 'period_out_of_bounds'],
  ])('%s: nothing is written (a resync never shortens or ends access)', (_label, body, reason) => {
    expect(planResyncWrite(UID, body, OPTIONS)).toEqual({ action: 'ignore', reason });
  });
});
