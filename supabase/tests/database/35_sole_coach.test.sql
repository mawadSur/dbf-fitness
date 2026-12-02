-- ============================================================================
-- 35_sole_coach.test.sql
--
-- Pins migrations 20261201100000_sole_coach.sql and 20261201100100_sole_coach_provisioning.sql
-- (single-coach mode):
--   * unset (the default): list_coaches / choose_coach / sign-up provisioning
--     behave exactly as before
--   * set_sole_coach() is admin / privileged-writer only, and refuses a target
--     that is not a coach
--   * once set: the directory is that one coach, choose_coach refuses anyone
--     else (coach_not_found), CONFIRMED coachless members are backfilled with the
--     coach AND the starter plan, an unconfirmed one is not, other coaches'
--     members stay put unless p_move_existing, and when moved their plan is kept
--   * the sole coach's accepting_members toggle does not apply to him: the
--     directory reports him accepting and choose_coach(him) works for a member on
--     another coach and for a coachless one; in multi-coach mode it applies again
--   * a sign-up (non-privileged trigger path) that is still UNCONFIRMED lands
--     coachless and plan-less (spam / spoofed sign-ups never reach the roster);
--     one confirmed at insert lands coached with the starter plan; confirming
--     later (fake GoTrue UPDATE, and the real auth.users trigger) assigns the
--     coach and the plan; client metadata still cannot pick the coach
--   * sole_coach_id(): null for anon, the id for authenticated
--   * clearing with null restores the multi-coach directory
--
-- Run with: supabase test db supabase/tests/database/35_sole_coach.test.sql
-- One transaction, rolled back. Fixture prefix 7a35... is unique to this file.
-- Assertions are about 7a35 fixtures, never about global counts: the seed's own
-- coaches (Dana) and any coachless seed member are also affected by the
-- backfill, and that is fine — it is all rolled back.
-- ============================================================================

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(61);

-- ---------------------------------------------------------------------------
-- Fixtures, as postgres (a privileged writer, so handle_new_auth_user skips).
--
--   01  Coach Haleem   the sole coach-to-be
--   02  Coach Other    another accepting coach
--   04  Fresh Member   no coach, no plan        -> backfilled + starter
--   05  Other Planned  member of 02 WITH a plan -> moved only with p_move_existing, plan kept
--   06  Other Planless member of 02, no plan    -> moved only with p_move_existing, gets starter
--   07  Admin
--   08  Chooser        no coach; exercises choose_coach before / during / after
--   09  Unconfirmed    no coach, auth.users NOT confirmed -> never backfilled; confirmed later
--   0d  Released       backfilled, then freed (as if their coach deleted the account)
--   0a  Sign-up        auth.users row for the simulated GoTrue insert, unconfirmed
--   0c  Sign-up conf.  auth.users row for the simulated GoTrue insert, already confirmed
--   0b  Sign-up 2      auth.users row for the simulated GoTrue insert after clearing
-- ---------------------------------------------------------------------------

insert into auth.users (id, instance_id, aud, role, email, encrypted_password,
                        email_confirmed_at, created_at, updated_at)
select u.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       'h35-' || u.n || '@test.invalid', 'x', case when u.confirmed then now() end, now(), now()
from (values
  ('7a350000-0000-4000-8000-000000000001'::uuid, '01', true),
  ('7a350000-0000-4000-8000-000000000002'::uuid, '02', true),
  ('7a350000-0000-4000-8000-000000000004'::uuid, '04', true),
  ('7a350000-0000-4000-8000-000000000005'::uuid, '05', true),
  ('7a350000-0000-4000-8000-000000000006'::uuid, '06', true),
  ('7a350000-0000-4000-8000-000000000007'::uuid, '07', true),
  ('7a350000-0000-4000-8000-000000000008'::uuid, '08', true),
  ('7a350000-0000-4000-8000-000000000009'::uuid, '09', false),
  ('7a350000-0000-4000-8000-00000000000d'::uuid, '0d', true),
  ('7a350000-0000-4000-8000-00000000000a'::uuid, '0a', false),
  ('7a350000-0000-4000-8000-00000000000c'::uuid, '0c', true),
  ('7a350000-0000-4000-8000-00000000000b'::uuid, '0b', false)
) as u(id, n, confirmed);

insert into public.profiles (id, role, coach_id, full_name) values
  ('7a350000-0000-4000-8000-000000000001', 'coach',  null, 'H35 Coach Haleem'),
  ('7a350000-0000-4000-8000-000000000002', 'coach',  null, 'H35 Coach Other'),
  ('7a350000-0000-4000-8000-000000000004', 'member', null, 'H35 Fresh Member'),
  ('7a350000-0000-4000-8000-000000000005', 'member', '7a350000-0000-4000-8000-000000000002', 'H35 Other Planned'),
  ('7a350000-0000-4000-8000-000000000006', 'member', '7a350000-0000-4000-8000-000000000002', 'H35 Other Planless'),
  ('7a350000-0000-4000-8000-000000000007', 'admin',  null, 'H35 Admin'),
  ('7a350000-0000-4000-8000-000000000008', 'member', null, 'H35 Chooser'),
  ('7a350000-0000-4000-8000-000000000009', 'member', null, 'H35 Unconfirmed'),
  ('7a350000-0000-4000-8000-00000000000d', 'member', null, 'H35 Released');

insert into public.workout_plans (id, member_id, coach_id, title) values
  ('7a350000-0000-4000-8000-0000000000a5', '7a350000-0000-4000-8000-000000000005',
   '7a350000-0000-4000-8000-000000000002', 'H35 Hand-written Plan');

-- The simulated GoTrue writer (same technique as 01_role_integrity): auth.users is
-- owned by supabase_auth_admin and postgres cannot SET ROLE to it, so the trigger
-- FUNCTIONS are fired from temp tables of the same shape while the session role is
-- `authenticated` — where is_privileged_writer() is false, exactly as under GoTrue.
-- One table for the /signup INSERT, one for the /verify UPDATE (confirmation).
create temporary table h35_fake_auth_users (
  id uuid primary key,
  email text,
  raw_user_meta_data jsonb,
  email_confirmed_at timestamptz,
  phone_confirmed_at timestamptz
) on commit drop;

create trigger handle_new_auth_user
  after insert on h35_fake_auth_users
  for each row execute function public.handle_new_auth_user();

create temporary table h35_fake_auth_confirm (
  id uuid primary key,
  email_confirmed_at timestamptz,
  phone_confirmed_at timestamptz
) on commit drop;

create trigger handle_auth_user_confirmed
  after update of email_confirmed_at, phone_confirmed_at on h35_fake_auth_confirm
  for each row execute function public.handle_auth_user_confirmed();

insert into h35_fake_auth_confirm (id) values
  ('7a350000-0000-4000-8000-00000000000a'),
  ('7a350000-0000-4000-8000-00000000000b');

grant insert on h35_fake_auth_users to authenticated;
grant select, update on h35_fake_auth_confirm to authenticated;

select is(
  (select sole_coach_id from public.app_settings),
  null::uuid, '01 the setting ships unset: the app stays multi-coach until an operator flips it');

-- ---------------------------------------------------------------------------
-- A. Unset: behaviour unchanged.
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '7a350000-0000-4000-8000-000000000008', true);

select is(public.sole_coach_id(), null::uuid, '02 sole_coach_id() is null while unset');

select is(
  (select count(*) from public.list_coaches() where coach_id in
     ('7a350000-0000-4000-8000-000000000001', '7a350000-0000-4000-8000-000000000002')),
  2::bigint, '03 unset: the directory lists every coach (both fixtures)');

select ok(
  exists (select 1 from public.list_coaches() where coach_id = '11111111-1111-1111-1111-111111111111'),
  '04 unset: ...including the seed''s Coach Dana');

select lives_ok(
  $$select public.choose_coach('7a350000-0000-4000-8000-000000000002')$$,
  '05 unset: a member may choose any accepting coach');

-- ---------------------------------------------------------------------------
-- B. Who may flip the switch.
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', '7a350000-0000-4000-8000-000000000004', true);
select throws_ok(
  $$select public.set_sole_coach('7a350000-0000-4000-8000-000000000001')$$,
  '42501', null, '06 a member cannot call set_sole_coach');

select set_config('request.jwt.claim.sub', '7a350000-0000-4000-8000-000000000001', true);
select throws_ok(
  $$select public.set_sole_coach('7a350000-0000-4000-8000-000000000001')$$,
  '42501', null, '07 ...nor can a coach, not even to make themselves the sole coach');

select throws_ok(
  $$select count(*) from public.app_settings$$,
  '42501', null, '08 the settings table is not readable by clients at all');

select throws_ok(
  $$update public.app_settings set sole_coach_id = '7a350000-0000-4000-8000-000000000001'$$,
  '42501', null, '09 ...nor writable');

select set_config('request.jwt.claim.sub', '7a350000-0000-4000-8000-000000000007', true);

select throws_ok(
  $$select public.set_sole_coach('7a350000-0000-4000-8000-000000000004')$$,
  'P0001', 'coach_not_found', '10 an admin cannot make a MEMBER the sole coach');

select throws_ok(
  $$select public.set_sole_coach('7a350000-0000-4000-8000-000000000007')$$,
  'P0001', 'coach_not_found', '11 ...nor an admin');

select throws_ok(
  $$select public.set_sole_coach('7a35ffff-0000-4000-8000-000000000000')$$,
  'P0001', 'coach_not_found', '12 ...nor a uuid that names nobody');

set local role postgres;
select is(
  (select sole_coach_id from public.app_settings),
  null::uuid, '13 none of the refused calls stored anything');

-- ---------------------------------------------------------------------------
-- C. An admin turns it on (default: do not move other coaches' members).
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '7a350000-0000-4000-8000-000000000007', true);

select cmp_ok(
  public.set_sole_coach('7a350000-0000-4000-8000-000000000001'),
  '>=', 2, '14 an admin sets the sole coach; the count covers at least the two coachless confirmed fixtures');

set local role postgres;

select is(
  (select sole_coach_id from public.app_settings),
  '7a350000-0000-4000-8000-000000000001'::uuid, '15 the setting is stored');

select is(
  (select coach_id from public.profiles where id = '7a350000-0000-4000-8000-000000000004'),
  '7a350000-0000-4000-8000-000000000001'::uuid, '16 a confirmed coachless member is backfilled onto the sole coach');

select is(
  (select source || '/' || needs_tailoring::text || '/' || coach_id::text
   from public.workout_plans where member_id = '7a350000-0000-4000-8000-000000000004'),
  'starter/true/7a350000-0000-4000-8000-000000000001',
  '17 ...and handed the starter plan, flagged for tailoring, under the sole coach');

select is(
  (select count(*) from public.workout_days wd
   join public.workout_plans wp on wp.id = wd.workout_plan_id
   where wp.member_id = '7a350000-0000-4000-8000-000000000004'),
  (select jsonb_array_length(template -> 'days')::bigint from public.plan_templates where is_starter),
  '18 the starter materialised every template day');

select is(
  (select count(*) from public.profiles
   where id in ('7a350000-0000-4000-8000-000000000005', '7a350000-0000-4000-8000-000000000006',
                '7a350000-0000-4000-8000-000000000008')
     and coach_id = '7a350000-0000-4000-8000-000000000002'),
  3::bigint, '19 without p_move_existing, other coaches'' members are NOT moved');

select is(
  (select coach_id from public.profiles where id = '22222222-2222-2222-2222-222222222222'),
  '11111111-1111-1111-1111-111111111111'::uuid, '20 ...seed members of Dana included');

select is(
  (select count(*) from public.workout_plans where member_id = '7a350000-0000-4000-8000-000000000006'),
  0::bigint, '21 ...and an unmoved member is not handed a plan either');

select is(
  (select coalesce(coach_id::text, 'null') || '/' ||
          (select count(*) from public.workout_plans where member_id = p.id)::text
     from public.profiles p where p.id = '7a350000-0000-4000-8000-000000000009'),
  'null/0', '22 an UNCONFIRMED coachless member is not backfilled: no coach, no plan, not on any roster');

-- The honest member count, taken here as postgres: under the member's own RLS the
-- profiles table shows only themselves, so it cannot be counted from inside section C.
create temporary table h35_expect on commit drop as
  select count(*)::integer as member_count from public.profiles
   where coach_id = '7a350000-0000-4000-8000-000000000001' and role = 'member';
grant select on h35_expect to authenticated;

-- sole_coach_id(): the client's read.
set local role authenticated;
select set_config('request.jwt.claim.sub', '7a350000-0000-4000-8000-000000000004', true);

select is(public.sole_coach_id(), '7a350000-0000-4000-8000-000000000001'::uuid,
  '23 sole_coach_id() returns the coach to an authenticated member');

select is(
  (select array_agg(coach_id) from public.list_coaches()),
  array['7a350000-0000-4000-8000-000000000001'::uuid],
  '24 list_coaches() is exactly the sole coach');

select is(
  (select member_count from public.list_coaches()),
  (select member_count from h35_expect),
  '25 ...with the same six columns and an honest member count');

-- The sole coach switches "Accepting members" off, and member 0d is freed (what
-- profiles_release_before_delete does when a coach deletes their account) — both as
-- postgres, which the guards let through.
set local role postgres;
insert into public.coach_profiles (coach_id, accepting_members)
values ('7a350000-0000-4000-8000-000000000001', false);
update public.profiles set coach_id = null where id = '7a350000-0000-4000-8000-00000000000d';

set local role authenticated;
select set_config('request.jwt.claim.sub', '7a350000-0000-4000-8000-000000000008', true);

select is(
  (select accepting_members from public.list_coaches()),
  true, '26 with his toggle off, the directory still reports the sole coach as accepting');

-- choose_coach under the switch. Chooser (08) is still on Coach Other.
select throws_ok(
  $$select public.choose_coach('11111111-1111-1111-1111-111111111111')$$,
  'P0001', 'coach_not_found', '27 choosing any other coach is coach_not_found');

select throws_ok(
  $$select public.choose_coach('7a350000-0000-4000-8000-000000000002')$$,
  'P0001', 'coach_not_found', '28 ...even the coach the member is still on');

select throws_ok(
  $$update public.profiles set coach_id = '7a350000-0000-4000-8000-000000000001'
     where id = '7a350000-0000-4000-8000-000000000008'$$,
  '42501', null, '29 the guard is intact: a direct coach_id write is still refused');

select lives_ok(
  $$select public.choose_coach('7a350000-0000-4000-8000-000000000001')$$,
  '30 a member on another coach may choose the sole coach, even with his toggle off');

set local role postgres;
select is(
  (select coach_id from public.profiles where id = '7a350000-0000-4000-8000-000000000008'),
  '7a350000-0000-4000-8000-000000000001'::uuid, '31 ...and really moved the member');
select is(
  (select count(*) from public.workout_plans where member_id = '7a350000-0000-4000-8000-000000000008'),
  1::bigint, '32 ...keeping the one plan they got in section A (no duplicate starter)');

set local role authenticated;
select set_config('request.jwt.claim.sub', '7a350000-0000-4000-8000-00000000000d', true);

select lives_ok(
  $$select public.choose_coach('7a350000-0000-4000-8000-000000000001')$$,
  '33 a coachless (released) member is not stranded: choosing the sole coach works with his toggle off');

set local role postgres;
select is(
  (select coach_id from public.profiles where id = '7a350000-0000-4000-8000-00000000000d'),
  '7a350000-0000-4000-8000-000000000001'::uuid, '34 ...and they are his again');

-- anon
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select is(public.sole_coach_id(), null::uuid, '35 sole_coach_id() is null for anon');
select is((select count(*) from public.list_coaches()), 0::bigint, '36 anon still reads no directory');
select throws_ok(
  $$select public.set_sole_coach(null)$$,
  '42501', null, '37 anon cannot touch the switch');

-- ---------------------------------------------------------------------------
-- D. p_move_existing, from the SQL editor (privileged writer, no end user).
-- ---------------------------------------------------------------------------
set local role postgres;
select set_config('request.jwt.claim.sub', '', true);

select cmp_ok(
  public.set_sole_coach('7a350000-0000-4000-8000-000000000001', true),
  '>=', 2, '38 a privileged writer may call it; moving existing members counts them');

select is(
  (select count(*) from public.profiles
   where id in ('7a350000-0000-4000-8000-000000000005', '7a350000-0000-4000-8000-000000000006')
     and coach_id = '7a350000-0000-4000-8000-000000000001'),
  2::bigint, '39 p_move_existing moves other coaches'' members onto the sole coach');

select is(
  (select coach_id from public.profiles where id = '22222222-2222-2222-2222-222222222222'),
  '7a350000-0000-4000-8000-000000000001'::uuid, '40 ...seed members included');

select is(
  (select id::text || '/' || source || '/' || title
   from public.workout_plans where member_id = '7a350000-0000-4000-8000-000000000005'),
  '7a350000-0000-4000-8000-0000000000a5/coach/H35 Hand-written Plan',
  '41 a moved member keeps exactly their existing plan');

select is(
  (select source from public.workout_plans where member_id = '7a350000-0000-4000-8000-000000000006'),
  'starter', '42 a moved member who had no plan gets the starter');

select is(
  (select count(*) from public.profiles where role = 'member'
      and id <> '7a350000-0000-4000-8000-000000000009'
      and coach_id is distinct from '7a350000-0000-4000-8000-000000000001'),
  0::bigint, '43 after a full move every confirmed member is on the sole coach');

select is(
  (select coach_id from public.profiles where id = '7a350000-0000-4000-8000-000000000009'),
  null::uuid, '44 ...and the unconfirmed one is still on nobody''s roster');

-- ---------------------------------------------------------------------------
-- E. Sign-ups and confirmation while the switch is on.
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '', true);

-- A /signup with confirmations on: the row arrives unconfirmed.
insert into h35_fake_auth_users (id, email, raw_user_meta_data) values
  ('7a350000-0000-4000-8000-00000000000a', 'h35-0a@test.invalid',
   '{"full_name":"H35 Sign Up","role":"coach","coach_id":"7a350000-0000-4000-8000-000000000002"}'::jsonb);

-- An already-confirmed insert (instant-confirm tooling).
insert into h35_fake_auth_users (id, email, raw_user_meta_data, email_confirmed_at) values
  ('7a350000-0000-4000-8000-00000000000c', 'h35-0c@test.invalid',
   '{"full_name":"H35 Sign Up Confirmed","coach_id":"7a350000-0000-4000-8000-000000000002"}'::jsonb, now());

set local role postgres;

select is(
  (select role || '/' || coalesce(coach_id::text, 'null') from public.profiles
    where id = '7a350000-0000-4000-8000-00000000000a'),
  'member/null',
  '45 an UNCONFIRMED sign-up is provisioned as a coachless member; metadata role/coach_id are ignored');

select is(
  (select count(*) from public.workout_plans where member_id = '7a350000-0000-4000-8000-00000000000a'),
  0::bigint, '46 ...with no starter plan, so it is on no coach''s roster');

select is(
  (select role || '/' || coalesce(coach_id::text, 'null') from public.profiles
    where id = '7a350000-0000-4000-8000-00000000000c'),
  'member/7a350000-0000-4000-8000-000000000001',
  '47 a sign-up confirmed at insert is provisioned as a member of the sole coach; metadata coach_id ignored');

select is(
  (select source || '/' || needs_tailoring::text from public.workout_plans
    where member_id = '7a350000-0000-4000-8000-00000000000c'),
  'starter/true', '48 ...and lands with the starter plan');

-- GoTrue's /verify: the unconfirmed -> confirmed UPDATE, as a non-privileged writer.
set local role authenticated;
update h35_fake_auth_confirm set email_confirmed_at = now()
 where id = '7a350000-0000-4000-8000-00000000000a';

set local role postgres;

select is(
  (select coach_id from public.profiles where id = '7a350000-0000-4000-8000-00000000000a'),
  '7a350000-0000-4000-8000-000000000001'::uuid, '49 confirming the email assigns the sole coach');

select is(
  (select source || '/' || needs_tailoring::text from public.workout_plans
    where member_id = '7a350000-0000-4000-8000-00000000000a'),
  'starter/true', '50 ...and the starter plan');

-- The real trigger on auth.users, wired by the migration (an operator confirming by hand).
update auth.users set email_confirmed_at = now() where id = '7a350000-0000-4000-8000-000000000009';

select is(
  (select coach_id from public.profiles where id = '7a350000-0000-4000-8000-000000000009'),
  '7a350000-0000-4000-8000-000000000001'::uuid,
  '51 the auth.users confirmation trigger assigns the backfill-skipped member');

select is(
  (select count(*) from public.workout_plans
    where member_id = '7a350000-0000-4000-8000-000000000009' and source = 'starter'),
  1::bigint, '52 ...with the starter plan');

-- A second confirmation stamp is not a new sign-up: nothing is re-assigned.
update public.profiles set coach_id = '7a350000-0000-4000-8000-000000000002'
 where id = '7a350000-0000-4000-8000-000000000009';
update auth.users set email_confirmed_at = now() + interval '1 minute'
 where id = '7a350000-0000-4000-8000-000000000009';

select is(
  (select coach_id from public.profiles where id = '7a350000-0000-4000-8000-000000000009'),
  '7a350000-0000-4000-8000-000000000002'::uuid,
  '53 re-confirming an already-confirmed account never moves the member');

-- ---------------------------------------------------------------------------
-- F. Clearing restores multi-coach behaviour.
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '7a350000-0000-4000-8000-000000000007', true);

select is(public.set_sole_coach(null), 0, '54 an admin clears the switch; nobody is reassigned');

select set_config('request.jwt.claim.sub', '7a350000-0000-4000-8000-000000000008', true);

select is(public.sole_coach_id(), null::uuid, '55 sole_coach_id() is null again');

select is(
  (select count(*) from public.list_coaches() where coach_id in
     ('7a350000-0000-4000-8000-000000000001', '7a350000-0000-4000-8000-000000000002',
      '11111111-1111-1111-1111-111111111111')),
  3::bigint, '56 the full directory is back');

select is(
  (select accepting_members from public.list_coaches()
    where coach_id = '7a350000-0000-4000-8000-000000000001'),
  false, '57 multi-coach again: Haleem''s own toggle is reported as he set it');

select lives_ok(
  $$select public.choose_coach('7a350000-0000-4000-8000-000000000002')$$,
  '58 a member may choose another coach again');

select throws_ok(
  $$select public.choose_coach('7a350000-0000-4000-8000-000000000001')$$,
  'P0001', 'coach_not_accepting', '59 ...and the toggle is enforced again for a coach who is no longer the sole coach');

select set_config('request.jwt.claim.sub', '', true);
insert into h35_fake_auth_users (id, email, raw_user_meta_data) values
  ('7a350000-0000-4000-8000-00000000000b', 'h35-0b@test.invalid', '{"full_name":"H35 Later"}'::jsonb);
update h35_fake_auth_confirm set email_confirmed_at = now()
 where id = '7a350000-0000-4000-8000-00000000000b';

set local role postgres;
select is(
  (select coalesce(coach_id::text, 'null') from public.profiles
    where id = '7a350000-0000-4000-8000-00000000000b'),
  'null', '60 with the switch off, a sign-up is provisioned coachless, exactly as before');

select is(
  (select count(*) from public.workout_plans where member_id = '7a350000-0000-4000-8000-00000000000b'),
  0::bigint, '61 ...and confirming it assigns nobody and hands out no plan');

select * from finish();
rollback;
