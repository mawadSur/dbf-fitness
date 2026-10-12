-- ============================================================================
-- 35_revenuecat_webhook.test.sql
--
-- Pins migration 20261012100000 (subscription_events.provider_event_id and
-- public.apply_revenuecat_event, the revenuecat-webhook Edge Function's write).
-- The event -> write mapping itself is pinned by
-- supabase/functions/revenuecat-webhook/logic.test.ts; this file feeds the SQL
-- function the writes that mapping produces.
--
-- Run with: supabase test db supabase/tests/database/35_revenuecat_webhook.test.sql
--       or: psql "$DB_URL" -v ON_ERROR_STOP=1 -f <this file>
-- One transaction, rolled back. Fixture prefix 7a35… is unique to this file.
-- now() is frozen for the transaction, so "now() + interval" comparisons are exact.
-- ============================================================================

begin;

create extension if not exists pgtap with schema extensions;

set local search_path = public, extensions;

select plan(36);

-- ---------------------------------------------------------------------------
-- Fixtures (superuser, RLS bypassed, rolled back at the end).
--   ..01 member M1 (purchase/renew/cancel/refund)   ..02 member M2 (billing issue/expiry)
--   ..03 member M3 (manually paid)                  ..04 coach C1
--   ..05 member M4 (no row at all)
-- ---------------------------------------------------------------------------

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, created_at, updated_at)
select u.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       'h35-' || u.n || '@test.invalid', 'x', now(), now()
from (values
  ('7a350000-0000-4000-8000-000000000001'::uuid, 1),
  ('7a350000-0000-4000-8000-000000000002'::uuid, 2),
  ('7a350000-0000-4000-8000-000000000003'::uuid, 3),
  ('7a350000-0000-4000-8000-000000000004'::uuid, 4),
  ('7a350000-0000-4000-8000-000000000005'::uuid, 5)
) as u(id, n);

insert into public.profiles (id, full_name, role, coach_id) values
  ('7a350000-0000-4000-8000-000000000004', 'H35 Coach One',  'coach',  null),
  ('7a350000-0000-4000-8000-000000000001', 'H35 Member One', 'member', '7a350000-0000-4000-8000-000000000004'),
  ('7a350000-0000-4000-8000-000000000002', 'H35 Member Two', 'member', '7a350000-0000-4000-8000-000000000004'),
  ('7a350000-0000-4000-8000-000000000003', 'H35 Member Tri', 'member', '7a350000-0000-4000-8000-000000000004'),
  ('7a350000-0000-4000-8000-000000000005', 'H35 Member For', 'member', '7a350000-0000-4000-8000-000000000004');

-- M3 paid an admin out of band, 90 days ahead.
insert into public.subscriptions (member_id, status, current_period_end, provider)
values ('7a350000-0000-4000-8000-000000000003', 'active', now() + interval '90 days', 'manual');

-- ---------------------------------------------------------------------------
-- Structure
-- ---------------------------------------------------------------------------

select has_column('public', 'subscription_events', 'provider_event_id',
                  'subscription_events.provider_event_id exists');                          -- 1
select ok(
  (select indisunique from pg_index
    where indexrelid = 'public.subscription_events_provider_event_id_key'::regclass),
  'provider_event_id has a unique index');                                                 -- 2

-- ---------------------------------------------------------------------------
-- As the service role (how the Edge Function calls it)
-- ---------------------------------------------------------------------------

set local role service_role;

-- INITIAL_PURCHASE
select is(
  (select outcome from public.apply_revenuecat_event(
     'evt-35-01', '7a350000-0000-4000-8000-000000000001', 'active', now() + interval '30 days',
     false, true, false, 'otx-1', 999, 'USD', 'revenuecat: INITIAL_PURCHASE')),
  'applied',
  'purchase: an active event for a member is applied');                                    -- 3
select is((select status from public.subscriptions
            where member_id = '7a350000-0000-4000-8000-000000000001'),
          'active', 'purchase: status active');                                            -- 4
select is((select provider || ':' || provider_ref from public.subscriptions
            where member_id = '7a350000-0000-4000-8000-000000000001'),
          'revenuecat:otx-1', 'purchase: provider revenuecat, ref = original transaction');  -- 5
select is((select current_period_end from public.subscriptions
            where member_id = '7a350000-0000-4000-8000-000000000001'),
          now() + interval '30 days', 'purchase: period end = expiration');                -- 6
select is((select state from public.subscription_state_row('7a350000-0000-4000-8000-000000000001')),
          'active', 'purchase: the state machine says active');                            -- 7
select is(
  (select kind || ':' || amount_cents || ':' || currency from public.subscription_events
    where provider_event_id = 'evt-35-01'),
  'webhook:999:USD', 'purchase: one webhook ledger row with the amount');                  -- 8

-- RENEWAL extends
select is(
  (select outcome from public.apply_revenuecat_event(
     'evt-35-02', '7a350000-0000-4000-8000-000000000001', 'active', now() + interval '60 days',
     false, true, false, 'otx-1', 999, 'USD', 'revenuecat: RENEWAL')),
  'applied', 'renewal: applied');                                                          -- 9
select is((select current_period_end from public.subscriptions
            where member_id = '7a350000-0000-4000-8000-000000000001'),
          now() + interval '60 days', 'renewal: period end extended');                     -- 10

-- A late-delivered older activating event never moves the end backwards.
select is(
  (select outcome from public.apply_revenuecat_event(
     'evt-35-03', '7a350000-0000-4000-8000-000000000001', 'active', now() + interval '30 days',
     false, true, false, 'otx-1', null, null, 'revenuecat: INITIAL_PURCHASE (late)')),
  'applied', 'out of order: the late event is still ledgered');                            -- 11
select is((select current_period_end from public.subscriptions
            where member_id = '7a350000-0000-4000-8000-000000000001'),
          now() + interval '60 days', 'out of order: extend_only kept the later end');      -- 12

-- Idempotent replay
select is(
  (select outcome || ':' || applied::text from public.apply_revenuecat_event(
     'evt-35-02', '7a350000-0000-4000-8000-000000000001', 'active', now() + interval '60 days',
     false, true, false, 'otx-1', 999, 'USD', 'revenuecat: RENEWAL')),
  'duplicate:false', 'replay: the same event id is a no-op');                              -- 13
select is((select count(*)::int from public.subscription_events
            where member_id = '7a350000-0000-4000-8000-000000000001'),
          3, 'replay: no second ledger row');                                              -- 14

-- CANCELLATION keeps access to the period end
select is(
  (select outcome from public.apply_revenuecat_event(
     'evt-35-04', '7a350000-0000-4000-8000-000000000001', 'canceled', now() + interval '60 days',
     false, false, true, 'otx-1', null, null, 'revenuecat: CANCELLATION / UNSUBSCRIBE')),
  'applied', 'cancel: applied');                                                           -- 15
select is((select status || ':' || cancel_at_period_end::text from public.subscriptions
            where member_id = '7a350000-0000-4000-8000-000000000001'),
          'canceled:true', 'cancel: canceled, cancel_at_period_end');                      -- 16
select is((select state from public.subscription_state_row('7a350000-0000-4000-8000-000000000001')),
          'active', 'cancel: access continues until the paid period ends');                -- 17

-- Refund (CUSTOMER_SUPPORT): end moved to now; one second back so the frozen now() is past it.
-- p_ends_now (20261012120000): shortening the period is the point, not an out-of-order retry.
select is(
  (select outcome from public.apply_revenuecat_event(
     'evt-35-05', '7a350000-0000-4000-8000-000000000001', 'canceled', now() - interval '1 second',
     false, false, true, 'otx-1', 999, 'USD', 'revenuecat: CANCELLATION / CUSTOMER_SUPPORT (refund)',
     p_ends_now => true)),
  'applied', 'refund: applied');                                                           -- 18
select is((select state from public.subscription_state_row('7a350000-0000-4000-8000-000000000001')),
          'expired', 'refund: access ends immediately (canceled gets no grace)');          -- 19

-- BILLING_ISSUE -> grace. M2 bought a period that ended 3 days ago, then the renewal failed.
select is(
  (select outcome from public.apply_revenuecat_event(
     'evt-35-10', '7a350000-0000-4000-8000-000000000002', 'active', now() - interval '3 days',
     false, true, false, 'otx-2', 999, 'USD', 'revenuecat: INITIAL_PURCHASE')),
  'applied', 'billing: setup purchase applied');                                           -- 20
select is(
  (select outcome from public.apply_revenuecat_event(
     'evt-35-11', '7a350000-0000-4000-8000-000000000002', 'past_due', now() + interval '13 days',
     true, false, false, 'otx-2', null, null, 'revenuecat: BILLING_ISSUE')),
  'applied', 'billing: billing issue applied');                                            -- 21
select is((select status || ':' || (current_period_end = now() - interval '3 days')::text
             from public.subscriptions
            where member_id = '7a350000-0000-4000-8000-000000000002'),
          'past_due:true', 'billing: past_due, the existing period end is kept');          -- 22
select is((select state from public.subscription_state_row('7a350000-0000-4000-8000-000000000002')),
          'grace', 'billing: the late payer is in grace');                                 -- 23

-- EXPIRATION
select is(
  (select outcome from public.apply_revenuecat_event(
     'evt-35-12', '7a350000-0000-4000-8000-000000000002', 'canceled', now() - interval '3 days',
     false, false, true, 'otx-2', null, null, 'revenuecat: EXPIRATION')),
  'applied', 'expiration: applied');                                                       -- 24
select is((select state from public.subscription_state_row('7a350000-0000-4000-8000-000000000002')),
          'expired', 'expiration: canceled past its end is expired (no grace)');           -- 25

-- Manual-period protection: an event that would leave M3 before their paid date.
select is(
  (select outcome from public.apply_revenuecat_event(
     'evt-35-20', '7a350000-0000-4000-8000-000000000003', 'active', now() + interval '30 days',
     false, true, false, 'otx-3', 999, 'USD', 'revenuecat: INITIAL_PURCHASE')),
  'manual_period_kept', 'manual: a shorter store period does not overwrite a manual one'); -- 26
select is((select provider || ':' || (current_period_end = now() + interval '90 days')::text
             from public.subscriptions
            where member_id = '7a350000-0000-4000-8000-000000000003'),
          'manual:true', 'manual: the row is untouched');                                  -- 27
select is((select count(*)::int from public.subscription_events
            where provider_event_id = 'evt-35-20'),
          1, 'manual: the event is still ledgered (and so replay-protected)');             -- 28
select is(
  (select outcome from public.apply_revenuecat_event(
     'evt-35-21', '7a350000-0000-4000-8000-000000000003', 'canceled', now() + interval '30 days',
     false, false, true, 'otx-3', null, null, 'revenuecat: CANCELLATION')),
  'manual_period_kept', 'manual: a store cancel cannot shorten a manual period either');   -- 29
select is(
  (select outcome from public.apply_revenuecat_event(
     'evt-35-22', '7a350000-0000-4000-8000-000000000003', 'active', now() + interval '120 days',
     false, true, false, 'otx-3', 999, 'USD', 'revenuecat: RENEWAL')),
  'applied', 'manual: a store period LATER than the manual one takes over');               -- 30

-- Who the event may be about
select is(
  (select outcome from public.apply_revenuecat_event(
     'evt-35-30', '7a350000-0000-4000-8000-000000000004', 'active', now() + interval '30 days')),
  'not_a_member', 'resolve: a coach is not a member; nothing written');                    -- 31
select is(
  (select outcome from public.apply_revenuecat_event(
     'evt-35-31', '7a350000-0000-4000-8000-00000000dead', 'active', now() + interval '30 days')),
  'not_a_member', 'resolve: an unknown uuid is ignored, not raised');                      -- 32
select is(
  (select outcome from public.apply_revenuecat_event(
     'evt-35-32', '7a350000-0000-4000-8000-000000000005', 'past_due', null, true)),
  'missing_period', 'billing issue with no row and no expiration writes nothing');         -- 33
select throws_ok(
  $$ select public.apply_revenuecat_event('evt-35-33', '7a350000-0000-4000-8000-000000000005',
                                          'trialing', now() + interval '1 day') $$,
  '22023', 'invalid_event', 'an unknown status is refused');                               -- 34

-- ---------------------------------------------------------------------------
-- Nobody but the service role may call it
-- ---------------------------------------------------------------------------

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '7a350000-0000-4000-8000-000000000005', true);

select throws_ok(
  $$ select public.apply_revenuecat_event('evt-35-40', '7a350000-0000-4000-8000-000000000005',
                                          'active', now() + interval '30 days') $$,
  '42501', 'service role required',
  'authenticated: a member cannot grant themselves a subscription');                       -- 35

reset role;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);

select throws_ok(
  $$ select public.apply_revenuecat_event('evt-35-41', '7a350000-0000-4000-8000-000000000005',
                                          'active', now() + interval '30 days') $$,
  '42501', 'service role required',
  'anon: refused with 42501 instead of crashing');                                         -- 36

reset role;

select * from finish();
rollback;
