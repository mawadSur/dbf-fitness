-- ============================================================================
-- 37_revenuecat_event_ordering.test.sql
--
-- Pins migration 20261012120000: apply_revenuecat_event() ignores out-of-order
-- (stale) RevenueCat events, and a running manual period cannot be taken over
-- or shortened by a non-activating event.
--
-- Run with: supabase test db supabase/tests/database/37_revenuecat_event_ordering.test.sql
--       or: psql "$DB_URL" -v ON_ERROR_STOP=1 -f <this file>
-- One transaction, rolled back. Fixture prefix 7a37… is unique to this file.
-- now() is frozen for the transaction, so "now() + interval" comparisons are exact.
-- ============================================================================

begin;

create extension if not exists pgtap with schema extensions;

set local search_path = public, extensions;

select plan(22);

-- ---------------------------------------------------------------------------
-- Fixtures (superuser, RLS bypassed, rolled back at the end).
--   ..01 M1 lapse -> re-subscribe -> late EXPIRATION retry
--   ..02 M2 uncancel -> late CANCELLATION retry
--   ..03 M3 manually paid, then store events
--   ..04 M4 events without a timestamp
--   ..05 coach
-- ---------------------------------------------------------------------------

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, created_at, updated_at)
select u.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       'h37-' || u.n || '@test.invalid', 'x', now(), now()
from (values
  ('7a370000-0000-4000-8000-000000000001'::uuid, 1),
  ('7a370000-0000-4000-8000-000000000002'::uuid, 2),
  ('7a370000-0000-4000-8000-000000000003'::uuid, 3),
  ('7a370000-0000-4000-8000-000000000004'::uuid, 4),
  ('7a370000-0000-4000-8000-000000000005'::uuid, 5)
) as u(id, n);

insert into public.profiles (id, full_name, role, coach_id) values
  ('7a370000-0000-4000-8000-000000000005', 'H37 Coach',      'coach',  null),
  ('7a370000-0000-4000-8000-000000000001', 'H37 Member One', 'member', '7a370000-0000-4000-8000-000000000005'),
  ('7a370000-0000-4000-8000-000000000002', 'H37 Member Two', 'member', '7a370000-0000-4000-8000-000000000005'),
  ('7a370000-0000-4000-8000-000000000003', 'H37 Member Tri', 'member', '7a370000-0000-4000-8000-000000000005'),
  ('7a370000-0000-4000-8000-000000000004', 'H37 Member For', 'member', '7a370000-0000-4000-8000-000000000005');

-- M3 paid an admin out of band, 60 days ahead.
insert into public.subscriptions (member_id, status, current_period_end, provider)
values ('7a370000-0000-4000-8000-000000000003', 'active', now() + interval '60 days', 'manual');

select has_column('public', 'subscriptions', 'provider_event_at',
                  'subscriptions.provider_event_at exists');                                -- 1

set local role service_role;

-- ---------------------------------------------------------------------------
-- M1: the EXPIRATION (t-2h) failed with a 500; the member re-subscribed (t-1h);
-- then the EXPIRATION retry lands.
-- ---------------------------------------------------------------------------

select is(
  (select outcome from public.apply_revenuecat_event(
     'evt-37-01', '7a370000-0000-4000-8000-000000000001', 'active', now() + interval '30 days',
     false, true, false, 'otx-1', 999, 'USD', 'revenuecat: INITIAL_PURCHASE',
     now() - interval '1 hour')),
  'applied', 'm1: the re-subscription is applied');                                       -- 2
select is((select provider_event_at from public.subscriptions
            where member_id = '7a370000-0000-4000-8000-000000000001'),
          now() - interval '1 hour', 'm1: the newest event time is remembered');           -- 3
select is(
  (select outcome || ':' || applied::text from public.apply_revenuecat_event(
     'evt-37-02', '7a370000-0000-4000-8000-000000000001', 'canceled', now() - interval '1 day',
     false, false, true, 'otx-0', null, null, 'revenuecat: EXPIRATION',
     now() - interval '2 hours')),
  'stale:false', 'm1: the late EXPIRATION retry is stale');                                -- 4
select is((select status || ':' || (current_period_end = now() + interval '30 days')::text
             from public.subscriptions
            where member_id = '7a370000-0000-4000-8000-000000000001'),
          'active:true', 'm1: the paying member keeps the new period');                    -- 5
select is((select state from public.subscription_state_row('7a370000-0000-4000-8000-000000000001')),
          'active', 'm1: the state machine still says active');                            -- 6
select is((select count(*)::int from public.subscription_events
            where provider_event_id = 'evt-37-02' and note like '%[stale, not applied]'),
          1, 'm1: the stale event is still ledgered (replay guard + audit)');              -- 7

-- An OLDER activating event that still pushes the period later is new money: applied.
select is(
  (select outcome from public.apply_revenuecat_event(
     'evt-37-03', '7a370000-0000-4000-8000-000000000001', 'active', now() + interval '40 days',
     false, true, false, 'otx-1', null, null, 'revenuecat: SUBSCRIPTION_EXTENDED',
     now() - interval '3 hours')),
  'applied', 'm1: an older activating event with a later end is applied');                -- 8
select is((select provider_event_at from public.subscriptions
            where member_id = '7a370000-0000-4000-8000-000000000001'),
          now() - interval '1 hour', 'm1: the marker never moves backwards');              -- 9

-- ---------------------------------------------------------------------------
-- M2: RENEWAL (t-3h), UNCANCELLATION (t-1h), then the CANCELLATION (t-2h) retry.
-- ---------------------------------------------------------------------------

select is(
  (select outcome from public.apply_revenuecat_event(
     'evt-37-10', '7a370000-0000-4000-8000-000000000002', 'active', now() + interval '20 days',
     false, true, false, 'otx-2', 999, 'USD', 'revenuecat: RENEWAL', now() - interval '3 hours')),
  'applied', 'm2: renewal applied');                                                       -- 10
select is(
  (select outcome from public.apply_revenuecat_event(
     'evt-37-11', '7a370000-0000-4000-8000-000000000002', 'active', now() + interval '20 days',
     false, true, false, 'otx-2', null, null, 'revenuecat: UNCANCELLATION', now() - interval '1 hour')),
  'applied', 'm2: uncancellation applied');                                                -- 11
select is(
  (select outcome from public.apply_revenuecat_event(
     'evt-37-12', '7a370000-0000-4000-8000-000000000002', 'canceled', now() + interval '20 days',
     false, false, true, 'otx-2', null, null, 'revenuecat: CANCELLATION', now() - interval '2 hours')),
  'stale', 'm2: the late CANCELLATION retry is stale');                                    -- 12
select is((select status || ':' || cancel_at_period_end::text from public.subscriptions
            where member_id = '7a370000-0000-4000-8000-000000000002'),
          'active:false', 'm2: still active, still renewing (grace kept)');                -- 13
select is(
  (select outcome from public.apply_revenuecat_event(
     'evt-37-13', '7a370000-0000-4000-8000-000000000002', 'canceled', now() + interval '20 days',
     false, false, true, 'otx-2', null, null, 'revenuecat: CANCELLATION', now() - interval '30 minutes')),
  'applied', 'm2: a genuinely newer cancellation is applied');                             -- 14

-- ---------------------------------------------------------------------------
-- M3: manual period to +60d. A BILLING_ISSUE used to flip the row to revenuecat.
-- ---------------------------------------------------------------------------

select is(
  (select outcome from public.apply_revenuecat_event(
     'evt-37-20', '7a370000-0000-4000-8000-000000000003', 'past_due', null,
     true, false, false, 'otx-3', null, null, 'revenuecat: BILLING_ISSUE', now() - interval '1 hour')),
  'manual_period_kept', 'm3: a billing issue does not touch a running manual period');    -- 15
select is((select provider || ':' || status from public.subscriptions
            where member_id = '7a370000-0000-4000-8000-000000000003'),
          'manual:active', 'm3: still manual and active (no takeover)');                   -- 16
select is(
  (select outcome from public.apply_revenuecat_event(
     'evt-37-21', '7a370000-0000-4000-8000-000000000003', 'canceled', now() + interval '15 days',
     false, false, true, 'otx-3', null, null, 'revenuecat: EXPIRATION', now() - interval '30 minutes')),
  'manual_period_kept', 'm3: the following expiration cannot shorten it');                -- 17
select is(
  (select outcome from public.apply_revenuecat_event(
     'evt-37-22', '7a370000-0000-4000-8000-000000000003', 'active', now() + interval '60 days',
     false, true, false, 'otx-3', null, null, 'revenuecat: RENEWAL', now() - interval '20 minutes')),
  'manual_period_kept', 'm3: an activating event with the SAME end does not take over');  -- 18
select is((select provider || ':' || (current_period_end = now() + interval '60 days')::text
             from public.subscriptions
            where member_id = '7a370000-0000-4000-8000-000000000003'),
          'manual:true', 'm3: the manual row is exactly as the admin left it');            -- 19

-- ---------------------------------------------------------------------------
-- M4: no event timestamp at all.
-- ---------------------------------------------------------------------------

select is(
  (select outcome from public.apply_revenuecat_event(
     'evt-37-30', '7a370000-0000-4000-8000-000000000004', 'active', now() + interval '30 days',
     false, true, false, 'otx-4', 999, 'USD', 'revenuecat: INITIAL_PURCHASE')),
  'applied', 'm4: purchase applied');                                                      -- 20
select is(
  (select outcome from public.apply_revenuecat_event(
     'evt-37-31', '7a370000-0000-4000-8000-000000000004', 'canceled', now() - interval '1 day',
     false, false, true, 'otx-4', null, null, 'revenuecat: EXPIRATION')),
  'stale', 'm4: an untimed expiration may not cut a store period short');                  -- 21
select is(
  (select outcome from public.apply_revenuecat_event(
     'evt-37-32', '7a370000-0000-4000-8000-000000000004', 'canceled', now() - interval '1 second',
     false, false, true, 'otx-4', 999, 'USD', 'revenuecat: CANCELLATION / CUSTOMER_SUPPORT (refund)',
     null, true)),
  'applied', 'm4: a refund (p_ends_now) still ends access now');                           -- 22

reset role;

select * from finish();
rollback;
