# common.md — standing rules for `supabase/migrations/` and `supabase/tests/database/`

Cited by ~20 migration and test comments as "common.md". This file was referenced
everywhere but never actually committed; restored from the incident record in
the project's build ledger and the contract already implied by its own citations.
If you're reading a comment that points here expecting more context than below,
that citation predates this file and the rule it names should still hold —
treat the comment as authoritative for its own claim, and consider updating
this file to cover it explicitly.

## NEVER revoke EXECUTE from anon/authenticated on a SECURITY DEFINER function

**The rule:** every `SECURITY DEFINER` function in `public` must keep `EXECUTE`
granted to `anon` and `authenticated` (Postgres grants it by default at
`CREATE FUNCTION` time; do not `revoke ... from anon` or `... from authenticated`
on top of that). If a function must refuse a caller, it gates **in the function
body** — typically `if auth.uid() is null then raise exception ... using errcode
= '42501'; end if;` — never by removing the grant. `revoke all on function ...
from public;` (revoking the default-to-PUBLIC grant only) is fine and is the
project's standing pattern; the hazard is specifically revoking from `anon` or
`authenticated` themselves.

**Why — the incident:** during the initial build (Phase 1, RLS-hardening pass),
a `SECURITY DEFINER` helper function's blind verifier flagged that `EXECUTE` was
still granted to `anon` on three RLS-helper functions
(`is_coach_of_diet_plan`, `is_member_of_diet_plan`, `is_fellow_group_member`).
The fix was believed to be tightening the grant — `auth.uid()` is `NULL` for
`anon` anyway, so revoking `EXECUTE` looked like defense in depth with no
functional cost. It was reverted within the same session after this was found:

Revoking `EXECUTE` from `anon` on those functions made *every* query touching
`diet_plans`, `diet_plan_assignments`, or `group_members` as the `anon` role
crash the live Postgres backend with **SIGSEGV (signal 11)**:

```
LOG:  server process (PID 703) was terminated by signal 11: Segmentation fault
DETAIL:  Failed process was running: select count(*) from public.diet_plans;
```

Root-caused two ways: (1) calling one helper function directly as `anon`
(bypassing the table/RLS layer entirely) still crashed it, proving the trigger
is general — "a role without `EXECUTE` invokes this function" — not specific to
RLS policy evaluation; (2) a full `supabase db reset` reproduced the identical
crash on a freshly-built database, with `pg_proc.proacl` confirmed to show
`anon` absent from all three functions' ACLs at crash time, ruling out a stale
grant or corrupted catalog as an alternative explanation.

**Conclusion:** on this Postgres build (17.6, this platform), a role that an RLS
`USING` expression needs to invoke a `SECURITY DEFINER` function crashes the
backend — instead of raising a clean `permission denied` — if that role lacks
`EXECUTE` on it. The real security boundary is `auth.uid()` returning `NULL` for
`anon` (verified: the function still correctly returns `false`/raises for
`anon` once `EXECUTE` is restored), not restricting who may invoke the
predicate. Every migration since (`20260919120000_fix_rls_infinite_recursion.sql`
onward) follows this: helper/RPC functions gate in-body and keep `EXECUTE`
granted to `anon, authenticated`.

**The regression net:** `supabase/tests/database/17_validators_and_crash_sweep.test.sql`
calls every `SECURITY DEFINER`, non-trigger function in `public` as `anon`
three times each (a hardcoded name catalog, so a rename or an added definer
that forgets to update the test fails loudly) and asserts every refusal uses a
deliberate error code (`42501`, or `choose_coach`'s `P0001`
`not_authenticated`) — never an unhandled exception, which is what a crash
looks like from the test's side before it segfaults the connection outright.
`11_definer_functions.test.sql` covers the same functions' stateful/fixture-based
behavior. Any new `SECURITY DEFINER` function must be added to file 17's
catalog array, or the sweep silently stops covering it.

## The 404-vs-403 "existence vs. entitlement" contract

**The rule:** an endpoint that identifies a resource by id must distinguish
"that id names nothing" (`404`, a stable not-found code like `class_not_found`)
from "that id names something, but you may not have it" (`403 not_entitled`).
It must **not** collapse both into 404 — that leaks nothing, but it also means
a legitimate caller can't tell "typo'd the id" from "ask your coach for
access", and it means a function that's supposed to prove non-existence can't
be trusted to mean that.

**Why this needs a SECURITY DEFINER helper, not just RLS:** when a resource
row is loaded under the *caller's* RLS (the correct default — an Edge Function
should never see more than the caller is entitled to for the actual data), a
row the caller isn't entitled to is filtered out by the RLS policy exactly the
same way a row that doesn't exist is: zero rows, either way. Naively mapping
"zero rows" to `404` therefore reports `class_not_found` for both "no such
class" and "that class exists, but you're not its coach or a member of it" —
the second case should be `403 not_entitled`.

The fix is a narrow, `SECURITY DEFINER` **existence-only** check (e.g.
`public.live_class_exists(p_class uuid)`) that answers *only* "does a row with
this id exist at all", evaluated with no RLS filtering, and grants nothing
itself. The entitlement verdict still comes from the real, RLS-respecting
authority (e.g. `can_join_live_class`, evaluated as the caller) — the
existence helper only lets the caller pick the *correct refusal code* between
an already-decided 404 and an already-decided 403:

```
exists == false  -> 404 class_not_found   (nothing to be entitled to)
exists == true   -> 403 not_entitled      (exists; caller isn't authorized)
```

Disclosure tradeoff, accepted deliberately: an authenticated caller who already
holds a uuid can learn whether it names a real row (`404` vs `403`), even one
they can't otherwise see. This is acceptable because ids here are UUIDs (not
guessable/enumerable) and the existence helper answers `false` for `anon`
unconditionally (an in-body null-`auth.uid()` gate), so the unauthenticated
path stays a flat `401`/no-signal — only an already-authenticated caller who
already has a specific id gets the finer-grained code.

See `supabase/functions/agora-rtc-token/logic.ts`
(`resolveInvisibleClass`) for the reference implementation and
`supabase/functions/agora-rtc-token/logic.test.ts` for its test coverage.
