// revenuecat-sync — the signed-in app asks the server to re-read ITS OWN RevenueCat subscriber and
// write what RevenueCat holds into public.subscriptions.
//
// Why: a legacy buyer who redeems an offer code from the emailed link before signing in to the app
// redeems it as an anonymous RevenueCat user. The INITIAL_PURCHASE webhook then names no uuid and
// is ignored; logIn(uid) only aliases the anonymous id and nothing re-sends the purchase. Restore
// with no new transaction sends no webhook either. The paywall calls this after a restore or a
// redemption the store confirms, and when it opens while the store already holds the entitlement
// (see src/features/subscriptions/usePaywall.ts).
//
// POST (no body) with the caller's user JWT (verify_jwt stays ON).
//   200 { ok: true, outcome }           - applied / duplicate / manual_period_kept / not_a_member ...
//   200 { ok: true, ignored: <reason> } - RevenueCat holds no running entitlement: nothing written
//   401 unauthorized | 405 method_not_allowed
//   500 server_misconfigured            - no REVENUECAT_SECRET_API_KEY / Supabase env
//   502 lookup_failed | 500 apply_failed
//
// WHOSE subscriber is read: the owner of the verified JWT, always (nothing in a body is read). A
// resync only grants what RevenueCat grants (revenuecat-webhook/transfer.ts planResyncWrite):
// extend-only, never shortens or ends a period, so calling it repeatedly is harmless, and an
// unchanged state is a ledger 'duplicate' (resyncEventId).
//
// Env: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, REVENUECAT_SECRET_API_KEY
//      (required); REVENUECAT_ENTITLEMENT (default 'member'); REVENUECAT_ALLOW_SANDBOX.
// Logging: user ids are masked (safeErrorMessage); the secret is never logged.

import { createClient } from 'npm:@supabase/supabase-js@2';

import { DEFAULT_ENTITLEMENT, safeErrorMessage, toRpcArgs } from '../revenuecat-webhook/logic.ts';
import { planResyncWrite, resyncEventId, subscriberRequest } from '../revenuecat-webhook/transfer.ts';
import { rejectSyncRequest, syncResponseBody } from './logic.ts';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status: number): Response {
  return Response.json(body, { status, headers: CORS_HEADERS });
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS' && request.headers.get('Access-Control-Request-Method')) {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const authorization = request.headers.get('Authorization');
  const rejection = rejectSyncRequest(request.method, authorization);
  if (rejection) return json({ error: rejection.error }, rejection.status);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !anonKey || !serviceKey) {
    console.error('[revenuecat-sync] SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY are not set');
    return json({ error: 'server_misconfigured' }, 500);
  }

  const asCaller = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization! } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userError } = await asCaller.auth.getUser();
  const user = userData?.user ?? null;
  if (userError || !user) return json({ error: 'unauthorized' }, 401);

  const lookup = subscriberRequest(user.id, Deno.env.get('REVENUECAT_SECRET_API_KEY'));
  if (!lookup) {
    console.error('[revenuecat-sync] REVENUECAT_SECRET_API_KEY is not set');
    return json({ error: 'server_misconfigured' }, 500);
  }

  let body: unknown;
  try {
    const response = await fetch(lookup.url, { ...lookup.init, signal: AbortSignal.timeout(5_000) });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw new Error(`revenuecat status ${response.status}`);
    }
    body = await response.json();
  } catch (error) {
    console.error('[revenuecat-sync] subscriber lookup failed', safeErrorMessage(error));
    return json({ error: 'lookup_failed' }, 502);
  }

  const plan = planResyncWrite(user.id.toLowerCase(), body, {
    now: new Date(),
    entitlement: Deno.env.get('REVENUECAT_ENTITLEMENT') || DEFAULT_ENTITLEMENT,
    allowSandbox: Deno.env.get('REVENUECAT_ALLOW_SANDBOX'),
  });
  if (plan.action === 'ignore') return json(syncResponseBody(plan), 200);

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await admin.rpc('apply_revenuecat_event', toRpcArgs(resyncEventId(plan), plan));
  if (error) {
    console.error('[revenuecat-sync] apply failed', safeErrorMessage(error));
    return json({ error: 'apply_failed' }, 500);
  }
  const row = (Array.isArray(data) ? data[0] : data) as { outcome?: string } | null;
  console.log(`[revenuecat-sync] -> ${row?.outcome ?? 'unknown'}`);
  return json(syncResponseBody(plan, row?.outcome), 200);
});
