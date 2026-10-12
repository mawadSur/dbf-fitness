import {
  DEFAULT_ENTITLEMENT,
  MAX_BODY_BYTES,
  MAX_TRANSFER_MEMBERS,
  entitlementMatches,
  isBodyTooLarge,
  isSandboxBlocked,
  parseWebhookBody,
  planEvent,
  rejectInvocation,
  resolveMemberId,
  safeErrorMessage,
  timingSafeEqual,
  toAmount,
  toRpcArgs,
  type RevenueCatEvent,
  type SubscriptionWrite,
} from './logic';

const UID = '11111111-1111-4111-8111-111111111111';
const NOW = new Date('2026-10-12T12:00:00Z');
const EXPIRES_MS = Date.parse('2026-11-12T12:00:00Z');
const SECRET = 'Bearer s3cr3t-webhook-value';

const OPTIONS = { now: NOW, entitlement: DEFAULT_ENTITLEMENT, allowSandbox: undefined };

function body(overrides: Record<string, unknown> = {}): unknown {
  return {
    api_version: '1.0',
    event: {
      id: 'evt-1',
      type: 'INITIAL_PURCHASE',
      app_user_id: UID,
      original_app_user_id: UID,
      aliases: [UID],
      original_transaction_id: '2000000123',
      expiration_at_ms: EXPIRES_MS,
      event_timestamp_ms: NOW.getTime(),
      period_type: 'NORMAL',
      environment: 'PRODUCTION',
      price_in_purchased_currency: 9.99,
      currency: 'USD',
      store: 'APP_STORE',
      entitlement_ids: ['member'],
      ...overrides,
    },
  };
}

function event(overrides: Record<string, unknown> = {}): RevenueCatEvent {
  const parsed = parseWebhookBody(body(overrides));
  if ('error' in parsed) throw new Error(`fixture did not parse: ${parsed.error}`);
  return parsed;
}

function applied(overrides: Record<string, unknown> = {}): SubscriptionWrite {
  const plan = planEvent(event(overrides), OPTIONS);
  if (plan.action !== 'apply') {
    throw new Error(`expected apply, got ${plan.action === 'ignore' ? plan.reason : plan.action}`);
  }
  return plan;
}

describe('timingSafeEqual', () => {
  it('is true only for identical strings', () => {
    expect(timingSafeEqual('abc', 'abc')).toBe(true);
    expect(timingSafeEqual('', '')).toBe(true);
    expect(timingSafeEqual('abc', 'abd')).toBe(false);
    expect(timingSafeEqual('abc', 'ab')).toBe(false);
    expect(timingSafeEqual('ab', 'abc')).toBe(false);
    expect(timingSafeEqual('abc', '')).toBe(false);
  });

  it('a prefix of the secret plus padding does not match', () => {
    expect(timingSafeEqual(SECRET, `${SECRET}\u0000`)).toBe(false);
  });
});

describe('rejectInvocation', () => {
  it('lets the exact configured header through', () => {
    expect(rejectInvocation('POST', SECRET, SECRET)).toBeNull();
  });

  it.each(['GET', 'PUT', 'DELETE', 'OPTIONS'])('405s %s before looking at auth', (method) => {
    expect(rejectInvocation(method, SECRET, SECRET)).toEqual({ status: 405, error: 'method_not_allowed' });
    expect(rejectInvocation(method, null, undefined)).toEqual({ status: 405, error: 'method_not_allowed' });
  });

  it('fails closed with 500 when the secret is unset or empty', () => {
    expect(rejectInvocation('POST', SECRET, undefined)).toEqual({ status: 500, error: 'server_misconfigured' });
    expect(rejectInvocation('POST', '', '')).toEqual({ status: 500, error: 'server_misconfigured' });
  });

  it.each([null, '', 'Bearer wrong', SECRET.toLowerCase(), `${SECRET} `, 's3cr3t-webhook-value'])(
    '401s %p',
    (header) => {
      expect(rejectInvocation('POST', header, SECRET)).toEqual({ status: 401, error: 'unauthorized' });
    }
  );
});

describe('isBodyTooLarge', () => {
  it('passes a normal body and refuses oversized declared or observed lengths', () => {
    expect(isBodyTooLarge('2048', 2048)).toBe(false);
    expect(isBodyTooLarge(String(MAX_BODY_BYTES + 1))).toBe(true);
    expect(isBodyTooLarge(null, MAX_BODY_BYTES + 1)).toBe(true);
    expect(isBodyTooLarge('banana')).toBe(false);
  });
});

describe('parseWebhookBody', () => {
  it('normalises a v1 payload', () => {
    const parsed = event({ type: 'renewal' });
    expect(parsed).toMatchObject({
      id: 'evt-1',
      type: 'RENEWAL',
      appUserId: UID,
      originalTransactionId: '2000000123',
      expirationAtMs: EXPIRES_MS,
      environment: 'PRODUCTION',
      price: 9.99,
      currency: 'USD',
      store: 'APP_STORE',
      entitlementIds: ['member'],
    });
  });

  it.each([
    ['null', null],
    ['a string', 'event'],
    ['an array', []],
    ['no event', { api_version: '1.0' }],
    ['event not an object', { event: 'INITIAL_PURCHASE' }],
    ['no id', { event: { type: 'RENEWAL' } }],
    ['no type', { event: { id: 'evt' } }],
    ['numeric id', { event: { id: 7, type: 'RENEWAL' } }],
    ['oversized id', { event: { id: 'x'.repeat(201), type: 'RENEWAL' } }],
  ])('400s %s', (_label, payload) => {
    expect(parseWebhookBody(payload)).toEqual({ status: 400, error: 'invalid_payload' });
  });

  it('drops wrongly typed optional fields instead of trusting them', () => {
    const parsed = event({
      expiration_at_ms: '1790000000000',
      price_in_purchased_currency: 'free',
      aliases: [UID, 42, null],
      entitlement_ids: ['member', 3],
    });
    expect(parsed.expirationAtMs).toBeNull();
    expect(parsed.price).toBeNull();
    expect(parsed.aliases).toEqual([UID]);
    expect(parsed.entitlementIds).toEqual(['member']);
  });

  it('distinguishes an absent entitlement list from an empty one, and reads the legacy singular field', () => {
    expect(event({ entitlement_ids: undefined }).entitlementIds).toBeNull();
    expect(event({ entitlement_ids: [] }).entitlementIds).toEqual([]);
    expect(event({ entitlement_ids: undefined, entitlement_id: 'member' }).entitlementIds).toEqual(['member']);
  });
});

describe('resolveMemberId', () => {
  it('uses app_user_id when it is a uuid (lower-cased)', () => {
    expect(resolveMemberId(event({ app_user_id: UID.toUpperCase() }))).toBe(UID);
  });

  it('falls back to original_app_user_id, then aliases, for an anonymous app_user_id', () => {
    const other = '22222222-2222-4222-8222-222222222222';
    expect(resolveMemberId(event({ app_user_id: '$RCAnonymousID:abc', original_app_user_id: other }))).toBe(other);
    expect(
      resolveMemberId(event({ app_user_id: '$RCAnonymousID:abc', original_app_user_id: '$RCAnonymousID:abc' }))
    ).toBe(UID);
  });

  it('returns null when nothing is a uuid', () => {
    expect(
      resolveMemberId(
        event({ app_user_id: '$RCAnonymousID:abc', original_app_user_id: 'user-7', aliases: ['also-not'] })
      )
    ).toBeNull();
  });
});

describe('entitlementMatches / isSandboxBlocked', () => {
  it('filters by the configured entitlement only when a list is present', () => {
    expect(entitlementMatches(event(), 'member')).toBe(true);
    expect(entitlementMatches(event({ entitlement_ids: ['pro'] }), 'member')).toBe(false);
    expect(entitlementMatches(event({ entitlement_ids: [] }), 'member')).toBe(false);
    expect(entitlementMatches(event({ entitlement_ids: undefined }), 'member')).toBe(true);
    expect(entitlementMatches(event({ entitlement_ids: ['pro'] }), 'pro')).toBe(true);
  });

  it('blocks SANDBOX unless REVENUECAT_ALLOW_SANDBOX is exactly "true"', () => {
    const sandbox = event({ environment: 'SANDBOX' });
    expect(isSandboxBlocked(sandbox, undefined)).toBe(true);
    expect(isSandboxBlocked(sandbox, 'TRUE')).toBe(true);
    expect(isSandboxBlocked(sandbox, '1')).toBe(true);
    expect(isSandboxBlocked(sandbox, 'true')).toBe(false);
    expect(isSandboxBlocked(event(), undefined)).toBe(false);
  });
});

describe('toAmount', () => {
  it('converts to integer cents with a 3-letter code', () => {
    expect(toAmount(9.99, 'USD')).toEqual({ amountCents: 999, currency: 'USD' });
    expect(toAmount(0.1 + 0.2, 'EUR')).toEqual({ amountCents: 30, currency: 'EUR' });
  });

  it('stores the magnitude of a refund', () => {
    expect(toAmount(-9.99, 'USD')).toEqual({ amountCents: 999, currency: 'USD' });
  });

  it('drops the amount without a valid currency, and drops an out-of-bounds amount', () => {
    expect(toAmount(9.99, null)).toEqual({ amountCents: null, currency: null });
    expect(toAmount(9.99, 'usd')).toEqual({ amountCents: null, currency: null });
    expect(toAmount(9.99, 'USDT')).toEqual({ amountCents: null, currency: null });
    expect(toAmount(null, 'USD')).toEqual({ amountCents: null, currency: 'USD' });
    expect(toAmount(2_000_000, 'USD')).toEqual({ amountCents: null, currency: 'USD' });
  });
});

describe('planEvent — mapping table', () => {
  const expiry = new Date(EXPIRES_MS).toISOString();

  it.each([
    'INITIAL_PURCHASE',
    'RENEWAL',
    'PRODUCT_CHANGE',
    'UNCANCELLATION',
    'SUBSCRIPTION_EXTENDED',
    'TEMPORARY_ENTITLEMENT_GRANT',
  ])('%s -> active until expiration, never moved backwards', (type) => {
    expect(applied({ type })).toMatchObject({
      status: 'active',
      periodEnd: expiry,
      keepPeriodEnd: false,
      extendOnly: true,
      cancelAtPeriodEnd: false,
      memberId: UID,
      providerRef: '2000000123',
      amountCents: 999,
      currency: 'USD',
    });
  });

  it('an activating event without an expiration is ignored (the row needs a period end)', () => {
    expect(planEvent(event({ type: 'RENEWAL', expiration_at_ms: null }), OPTIONS)).toEqual({
      action: 'ignore',
      reason: 'missing_expiration',
    });
  });

  it('CANCELLATION -> canceled, access kept to the period end', () => {
    expect(applied({ type: 'CANCELLATION', cancel_reason: 'UNSUBSCRIBE' })).toMatchObject({
      status: 'canceled',
      periodEnd: expiry,
      keepPeriodEnd: false,
      cancelAtPeriodEnd: true,
    });
  });

  it('CANCELLATION without an expiration keeps the existing period end', () => {
    expect(applied({ type: 'CANCELLATION', expiration_at_ms: null })).toMatchObject({
      status: 'canceled',
      periodEnd: null,
      keepPeriodEnd: true,
    });
  });

  it('CANCELLATION by CUSTOMER_SUPPORT is a refund: access ends now', () => {
    const write = applied({ type: 'CANCELLATION', cancel_reason: 'CUSTOMER_SUPPORT', price_in_purchased_currency: -9.99 });
    expect(write).toMatchObject({
      status: 'canceled',
      periodEnd: NOW.toISOString(),
      keepPeriodEnd: false,
      amountCents: 999,
      endsNow: true,
    });
    expect(write.note).toContain('refund');
  });

  it('only a refund is allowed to cut the period short on purpose', () => {
    expect(applied({ type: 'EXPIRATION' }).endsNow).toBe(false);
    expect(applied({ type: 'CANCELLATION', cancel_reason: 'UNSUBSCRIBE' }).endsNow).toBe(false);
    expect(applied({ type: 'BILLING_ISSUE' }).endsNow).toBe(false);
  });

  it('every write carries event_timestamp_ms, so the SQL can drop a late retry as stale', () => {
    expect(applied({ type: 'EXPIRATION' }).eventAt).toBe(NOW.toISOString());
    expect(applied({ type: 'RENEWAL', event_timestamp_ms: null }).eventAt).toBeNull();
    // A timestamp from the far future would freeze the row against every real event: dropped.
    expect(applied({ event_timestamp_ms: NOW.getTime() + 2 * 86_400_000 }).eventAt).toBeNull();
    expect(applied({ event_timestamp_ms: Date.UTC(2019, 0, 1) }).eventAt).toBeNull();
  });

  it('CANCELLATION with BILLING_ERROR is a late payment, not a cancel: past_due keeps the grace', () => {
    expect(applied({ type: 'CANCELLATION', cancel_reason: 'BILLING_ERROR' })).toMatchObject({
      status: 'past_due',
      keepPeriodEnd: true,
      cancelAtPeriodEnd: false,
    });
  });

  it('BILLING_ISSUE -> past_due with the existing period end kept (expiration is the fallback)', () => {
    expect(applied({ type: 'BILLING_ISSUE' })).toMatchObject({
      status: 'past_due',
      periodEnd: expiry,
      keepPeriodEnd: true,
      extendOnly: false,
    });
  });

  it('EXPIRATION -> canceled at the expiration (or now when the event omits it)', () => {
    expect(applied({ type: 'EXPIRATION' })).toMatchObject({ status: 'canceled', periodEnd: expiry });
    expect(applied({ type: 'EXPIRATION', expiration_at_ms: null })).toMatchObject({
      status: 'canceled',
      periodEnd: NOW.toISOString(),
    });
  });

  it.each(['TEST', 'SUBSCRIBER_ALIAS', 'NON_RENEWING_PURCHASE', 'INVOICE_ISSUANCE', 'SOMETHING_NEW'])(
    '%s is acknowledged with no change',
    (type) => {
      expect(planEvent(event({ type }), OPTIONS)).toEqual({ action: 'ignore', reason: 'event_type_not_handled' });
    }
  );

  it('ignores sandbox, other entitlements and non-uuid users before mapping', () => {
    expect(planEvent(event({ environment: 'SANDBOX' }), OPTIONS)).toEqual({ action: 'ignore', reason: 'sandbox_ignored' });
    expect(planEvent(event({ environment: 'SANDBOX' }), { ...OPTIONS, allowSandbox: 'true' }).action).toBe('apply');
    expect(planEvent(event({ entitlement_ids: ['pro'] }), OPTIONS)).toEqual({
      action: 'ignore',
      reason: 'other_entitlement',
    });
    expect(
      planEvent(event({ app_user_id: 'x', original_app_user_id: 'y', aliases: [] }), OPTIONS)
    ).toEqual({ action: 'ignore', reason: 'app_user_id_not_a_uuid' });
  });

  it('ignores an expiration outside the sanity bounds', () => {
    expect(planEvent(event({ expiration_at_ms: Date.UTC(2019, 0, 1) }), OPTIONS)).toEqual({
      action: 'ignore',
      reason: 'period_out_of_bounds',
    });
    expect(planEvent(event({ expiration_at_ms: NOW.getTime() + 900 * 86_400_000 }), OPTIONS)).toEqual({
      action: 'ignore',
      reason: 'period_out_of_bounds',
    });
  });

  it('TRANSFER names every uuid account, receiving side first, for a fresh RevenueCat read', () => {
    const OTHER = '22222222-2222-4222-8222-222222222222';
    const plan = planEvent(
      event({
        type: 'TRANSFER',
        app_user_id: null,
        expiration_at_ms: null,
        transferred_from: [OTHER.toUpperCase(), '$RCAnonymousID:abc'],
        transferred_to: [UID, UID],
      }),
      OPTIONS
    );
    expect(plan).toEqual({
      action: 'transfer',
      members: [
        { memberId: UID, direction: 'to' },
        { memberId: OTHER, direction: 'from' },
      ],
      eventAt: NOW.toISOString(),
    });
  });

  it('TRANSFER between anonymous ids only, or in sandbox, writes nothing', () => {
    expect(
      planEvent(event({ type: 'TRANSFER', transferred_from: ['$RCAnonymousID:a'], transferred_to: ['b'] }), OPTIONS)
    ).toEqual({ action: 'ignore', reason: 'app_user_id_not_a_uuid' });
    expect(
      planEvent(event({ type: 'TRANSFER', environment: 'SANDBOX', transferred_to: [UID] }), OPTIONS)
    ).toEqual({ action: 'ignore', reason: 'sandbox_ignored' });
  });

  it('an account in both TRANSFER lists counts as receiving, and the list is capped', () => {
    const many = Array.from({ length: 30 }, (_, i) => `33333333-3333-4333-8333-${String(i).padStart(12, '0')}`);
    const plan = planEvent(event({ type: 'TRANSFER', transferred_from: [UID, ...many], transferred_to: [UID] }), OPTIONS);
    if (plan.action !== 'transfer') throw new Error('expected a transfer plan');
    expect(plan.members[0]).toEqual({ memberId: UID, direction: 'to' });
    expect(plan.members.filter((m) => m.memberId === UID)).toHaveLength(1);
    expect(plan.members).toHaveLength(MAX_TRANSFER_MEMBERS);
  });

  it('provider_ref falls back to app_user_id without an original_transaction_id', () => {
    expect(applied({ original_transaction_id: null }).providerRef).toBe(UID);
  });
});

describe('toRpcArgs', () => {
  it('maps a planned write onto the SQL function parameters', () => {
    const write = applied();
    expect(toRpcArgs('evt-1', write)).toEqual({
      p_event_id: 'evt-1',
      p_member: UID,
      p_status: 'active',
      p_period_end: new Date(EXPIRES_MS).toISOString(),
      p_keep_period_end: false,
      p_extend_only: true,
      p_cancel_at_period_end: false,
      p_provider_ref: '2000000123',
      p_amount_cents: 999,
      p_currency: 'USD',
      p_note: write.note,
      p_event_at: NOW.toISOString(),
      p_ends_now: false,
    });
  });
});

describe('safeErrorMessage', () => {
  it('masks uuids and truncates', () => {
    expect(safeErrorMessage(new Error(`no profile ${UID}`))).toBe('no profile [uid]');
    expect(safeErrorMessage({ message: 'x'.repeat(500) })).toHaveLength(200);
    expect(safeErrorMessage(undefined)).toBe('unknown error');
  });
});
