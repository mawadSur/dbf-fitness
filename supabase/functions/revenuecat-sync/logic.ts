// Pure parts of the revenuecat-sync Edge Function (Jest-tested in logic.test.ts).
//
// Type-only imports on purpose (see revenuecat-webhook/transfer.ts): a value import with a `.ts`
// extension would not type-check under the app's tsconfig, and Deno needs the extension.
import type { IgnoredEvent, SubscriptionWrite } from '../revenuecat-webhook/logic.ts';

export type Rejection = { status: number; error: string };

/** POST with a bearer token only; the token itself is verified by auth.getUser in index.ts. */
export function rejectSyncRequest(method: string, authorizationHeader: string | null): Rejection | null {
  if (method !== 'POST') return { status: 405, error: 'method_not_allowed' };
  if (!authorizationHeader || !/^Bearer\s+\S+$/i.test(authorizationHeader)) {
    return { status: 401, error: 'unauthorized' };
  }
  return null;
}

/** The response body for a planned resync that wrote nothing / was applied. Never carries ids. */
export function syncResponseBody(
  plan: SubscriptionWrite | IgnoredEvent,
  outcome?: string | null
): { ok: true; ignored: string } | { ok: true; outcome: string } {
  if (plan.action === 'ignore') return { ok: true, ignored: plan.reason };
  return { ok: true, outcome: outcome ?? 'unknown' };
}
