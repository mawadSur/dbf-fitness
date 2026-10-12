// revenuecat-webhook — turns RevenueCat subscription events into public.subscriptions rows.
//
// Called by RevenueCat, not by the app, so there is no Supabase JWT: verify_jwt is OFF for this
// function in supabase/config.toml and the request is authenticated instead by its Authorization
// header, which must equal the secret REVENUECAT_WEBHOOK_AUTH (constant-time compare, see
// logic.rejectInvocation). Configure the SAME value as the webhook's "Authorization header value"
// in the RevenueCat dashboard.
//
// POST RevenueCat webhook v1 JSON ({ api_version, event: {...} }).
//   200 { ok: true, outcome }            - applied / duplicate / manual_period_kept / ...
//   200 { ok: true, ignored: <reason> }  - acknowledged, nothing to do (TEST, sandbox, other
//                                          entitlement, unknown user, ...). Deliberately 200:
//                                          RevenueCat retries every non-2xx, and a retry cannot
//                                          fix any of these.
//   400 invalid_payload | 401 unauthorized | 405 method_not_allowed | 413 payload_too_large
//   500 server_misconfigured | apply_failed  (the only case a retry can help)
//
// TRANSFER (Restore on another DBF account) carries no expiration: every member it names is
// re-read from GET /v1/subscribers/{id} with REVENUECAT_SECRET_API_KEY and written as it stands
// (transfer.ts). Without that key a TRANSFER answers 500 server_misconfigured, so RevenueCat
// retries it once the secret is set.
//
// Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, REVENUECAT_WEBHOOK_AUTH (required);
//      REVENUECAT_SECRET_API_KEY (TRANSFER events; also used by delete-account);
//      REVENUECAT_ENTITLEMENT (default 'member'); REVENUECAT_ALLOW_SANDBOX ('true' to honour
//      SANDBOX purchases — dev/preview projects only).
//
// The RevenueCat app_user_id is the Supabase auth user id (the app calls Purchases.logIn(user.id)).
// Whether that id is an existing MEMBER, whether the event was already applied, and whether a
// manually paid period must be protected are all decided inside public.apply_revenuecat_event()
// (20261012100000_revenuecat_webhook.sql), atomically with the write. Entitlement itself is still
// computed only by public.subscription_state_row().
//
// Logging: user ids are masked (logic.safeErrorMessage); the secret is never logged.

import { createClient } from 'npm:@supabase/supabase-js@2';

import {
  DEFAULT_ENTITLEMENT,
  isBodyTooLarge,
  parseWebhookBody,
  planEvent,
  rejectInvocation,
  safeErrorMessage,
  toRpcArgs,
  type TransferPlan,
} from './logic.ts';
import { planTransferWrite, subscriberRequest, transferEventId } from './transfer.ts';

function json(body: unknown, status: number): Response {
  return Response.json(body, { status });
}

type Admin = ReturnType<typeof createClient>;

/** Applies one TRANSFER member by member. Any failure is a 500 (per-member ids keep retries idempotent). */
async function applyTransfer(
  admin: Admin,
  eventId: string,
  plan: TransferPlan,
  options: { now: Date; entitlement: string; allowSandbox: string | undefined }
): Promise<Response> {
  const secretKey = Deno.env.get('REVENUECAT_SECRET_API_KEY');
  const outcomes: string[] = [];
  for (const { memberId, direction } of plan.members) {
    const request = subscriberRequest(memberId, secretKey);
    if (!request) {
      console.error('[revenuecat-webhook] TRANSFER needs REVENUECAT_SECRET_API_KEY');
      return json({ error: 'server_misconfigured' }, 500);
    }
    let body: unknown;
    try {
      const response = await fetch(request.url, { ...request.init, signal: AbortSignal.timeout(5_000) });
      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined);
        throw new Error(`revenuecat status ${response.status}`);
      }
      body = await response.json();
    } catch (error) {
      console.error('[revenuecat-webhook] TRANSFER subscriber lookup failed', safeErrorMessage(error));
      return json({ error: 'apply_failed' }, 500);
    }

    const write = planTransferWrite(memberId, body, { ...options, eventAt: plan.eventAt, direction });
    if (write.action === 'ignore') {
      outcomes.push(write.reason);
      continue;
    }
    const { data, error } = await admin.rpc('apply_revenuecat_event', toRpcArgs(transferEventId(eventId, memberId), write));
    if (error) {
      console.error('[revenuecat-webhook] TRANSFER apply failed', safeErrorMessage(error));
      return json({ error: 'apply_failed' }, 500);
    }
    const row = (Array.isArray(data) ? data[0] : data) as { outcome?: string } | null;
    outcomes.push(row?.outcome ?? 'unknown');
  }
  console.log(`[revenuecat-webhook] TRANSFER -> ${outcomes.join(', ')}`);
  return json({ ok: true, outcomes }, 200);
}

Deno.serve(async (request: Request) => {
  const rejection = rejectInvocation(
    request.method,
    request.headers.get('Authorization'),
    Deno.env.get('REVENUECAT_WEBHOOK_AUTH')
  );
  if (rejection) {
    if (rejection.status === 500) console.error('[revenuecat-webhook] REVENUECAT_WEBHOOK_AUTH is not set');
    return json({ error: rejection.error }, rejection.status);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) {
    console.error('[revenuecat-webhook] SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are not set');
    return json({ error: 'server_misconfigured' }, 500);
  }

  if (isBodyTooLarge(request.headers.get('Content-Length'))) {
    return json({ error: 'payload_too_large' }, 413);
  }

  let body: unknown = null;
  try {
    const raw = await request.text();
    if (isBodyTooLarge(null, raw.length)) return json({ error: 'payload_too_large' }, 413);
    body = raw.length > 0 ? JSON.parse(raw) : null;
  } catch {
    body = null;
  }

  const event = parseWebhookBody(body);
  if ('error' in event) return json({ error: event.error }, event.status);

  const planOptions = {
    now: new Date(),
    entitlement: Deno.env.get('REVENUECAT_ENTITLEMENT') || DEFAULT_ENTITLEMENT,
    allowSandbox: Deno.env.get('REVENUECAT_ALLOW_SANDBOX'),
  };
  const plan = planEvent(event, planOptions);
  if (plan.action === 'ignore') {
    console.log(`[revenuecat-webhook] ${event.type} ignored: ${plan.reason}`);
    return json({ ok: true, ignored: plan.reason }, 200);
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  if (plan.action === 'transfer') return applyTransfer(admin, event.id, plan, planOptions);

  const { data, error } = await admin.rpc('apply_revenuecat_event', toRpcArgs(event.id, plan));
  if (error) {
    // 500 so RevenueCat retries; the function is idempotent on event.id, so a retry is safe.
    console.error(`[revenuecat-webhook] ${event.type} apply failed`, safeErrorMessage(error));
    return json({ error: 'apply_failed' }, 500);
  }

  const row = (Array.isArray(data) ? data[0] : data) as { outcome?: string } | null;
  const outcome = row?.outcome ?? 'unknown';
  console.log(`[revenuecat-webhook] ${event.type} -> ${outcome}`);
  return json({ ok: true, outcome }, 200);
});
