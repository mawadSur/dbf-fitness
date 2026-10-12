import { MAX_PERIOD_AHEAD_MS, MIN_PERIOD_END_MS, toRpcArgs, type SubscriptionWrite } from './logic';
import {
  TRANSFER_MAX_PERIOD_AHEAD_MS,
  TRANSFER_MIN_PERIOD_END_MS,
  activeEntitlement,
  planTransferWrite,
  subscriberRequest,
  transferEventId,
  type TransferWriteOptions,
} from './transfer';

const UID = '11111111-1111-4111-8111-111111111111';
const NOW = new Date('2026-10-12T12:00:00Z');
const EXPIRES = '2026-11-12T12:00:00Z';
const EVENT_AT = '2026-10-12T11:59:00.000Z';

const OPTIONS: TransferWriteOptions = {
  now: NOW,
  entitlement: 'member',
  allowSandbox: undefined,
  eventAt: EVENT_AT,
  direction: 'to',
};

function subscriber(overrides: { expires?: string | null; sandbox?: boolean; unsubscribed?: boolean } = {}) {
  const expires = overrides.expires === undefined ? EXPIRES : overrides.expires;
  return {
    subscriber: {
      entitlements: {
        member: { expires_date: expires, product_identifier: 'dbf_member_monthly' },
      },
      subscriptions: {
        dbf_member_monthly: {
          expires_date: expires,
          is_sandbox: overrides.sandbox ?? false,
          unsubscribe_detected_at: overrides.unsubscribed ? '2026-10-11T00:00:00Z' : null,
        },
      },
    },
  };
}

describe('subscriberRequest', () => {
  it('builds the server-side GET with the secret key', () => {
    expect(subscriberRequest(UID, ' sk_live ')).toEqual({
      url: `https://api.revenuecat.com/v1/subscribers/${UID}`,
      init: { method: 'GET', headers: { Authorization: 'Bearer sk_live', Accept: 'application/json' } },
    });
  });

  it.each([undefined, null, '', '  ', 'REPLACE_WITH_RC_SECRET'])('is null without a usable key (%p)', (key) => {
    expect(subscriberRequest(UID, key)).toBeNull();
  });
});

describe('transferEventId', () => {
  it('is unique per member and fits the 200-character ledger key', () => {
    expect(transferEventId('evt-9', UID)).toBe(`evt-9:${UID}`);
    expect(transferEventId('e'.repeat(200), UID).length).toBeLessThanOrEqual(200);
  });
});

describe('activeEntitlement', () => {
  it('reads a running entitlement and whether it will renew', () => {
    expect(activeEntitlement(subscriber(), 'member', undefined, NOW)).toEqual({
      expiresAtMs: Date.parse(EXPIRES),
      unsubscribed: false,
    });
    expect(activeEntitlement(subscriber({ unsubscribed: true }), 'member', undefined, NOW)?.unsubscribed).toBe(true);
  });

  it.each([
    ['an expired entitlement', subscriber({ expires: '2026-10-01T00:00:00Z' })],
    ['a lifetime (no expiry) entitlement', subscriber({ expires: null })],
    ['an unparseable expiry', subscriber({ expires: 'soon' })],
    ['no subscriber', { nope: true }],
    ['a non-object body', 'oops'],
  ])('is null for %s', (_label, body) => {
    expect(activeEntitlement(body, 'member', undefined, NOW)).toBeNull();
  });

  it('ignores other entitlements and, unless allowed, sandbox purchases', () => {
    expect(activeEntitlement(subscriber(), 'pro', undefined, NOW)).toBeNull();
    expect(activeEntitlement(subscriber({ sandbox: true }), 'member', undefined, NOW)).toBeNull();
    expect(activeEntitlement(subscriber({ sandbox: true }), 'member', 'true', NOW)).not.toBeNull();
  });
});

describe('planTransferWrite', () => {
  const applied = (write: ReturnType<typeof planTransferWrite>): SubscriptionWrite => {
    if (write.action !== 'apply') throw new Error(`expected apply, got ${write.reason}`);
    return write;
  };

  it('the receiving account gets an active row until the store expiry (Restore works)', () => {
    const write = applied(planTransferWrite(UID, subscriber(), OPTIONS));
    expect(write).toMatchObject({
      memberId: UID,
      status: 'active',
      periodEnd: new Date(EXPIRES).toISOString(),
      extendOnly: true,
      cancelAtPeriodEnd: false,
      endsNow: false,
      eventAt: EVENT_AT,
    });
    expect(toRpcArgs(transferEventId('evt-t', UID), write)).toMatchObject({
      p_event_id: `evt-t:${UID}`,
      p_status: 'active',
      p_extend_only: true,
      p_event_at: EVENT_AT,
    });
  });

  it('an unsubscribed entitlement moves over as canceled (access to the end, no grace)', () => {
    expect(applied(planTransferWrite(UID, subscriber({ unsubscribed: true }), OPTIONS))).toMatchObject({
      status: 'canceled',
      cancelAtPeriodEnd: true,
      extendOnly: true,
    });
  });

  it('the account the purchases left loses access now', () => {
    const write = applied(planTransferWrite(UID, { subscriber: { entitlements: {} } }, { ...OPTIONS, direction: 'from' }));
    expect(write).toMatchObject({ status: 'canceled', periodEnd: NOW.toISOString(), endsNow: true, extendOnly: false });
  });

  it('a "from" account that still holds the entitlement elsewhere keeps it', () => {
    expect(applied(planTransferWrite(UID, subscriber(), { ...OPTIONS, direction: 'from' })).status).toBe('active');
  });

  it('a receiving account without the entitlement writes nothing', () => {
    expect(planTransferWrite(UID, { subscriber: { entitlements: {} } }, OPTIONS)).toEqual({
      action: 'ignore',
      reason: 'transfer_not_entitled',
    });
  });

  it('refuses an expiry outside the sanity bounds, which mirror logic.ts', () => {
    expect(TRANSFER_MIN_PERIOD_END_MS).toBe(MIN_PERIOD_END_MS);
    expect(TRANSFER_MAX_PERIOD_AHEAD_MS).toBe(MAX_PERIOD_AHEAD_MS);
    const farFuture = new Date(NOW.getTime() + 900 * 86_400_000).toISOString();
    expect(planTransferWrite(UID, subscriber({ expires: farFuture }), OPTIONS)).toEqual({
      action: 'ignore',
      reason: 'period_out_of_bounds',
    });
  });
});
