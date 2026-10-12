-- ============================================================================
-- 36_user_blocks_unblock.test.sql
--
-- Covers supabase/migrations/20261012110000_user_blocks_unblock.sql and the
-- user_blocks policies the Profile -> "Blocked people" screen depends on.
--
-- What is asserted
--   A. the SELECT and DELETE policies on user_blocks still exist and are both
--      scoped to blocker_id = auth.uid()
--   B. list_my_blocks() returns ONLY the caller's own blocks, with the blocked
--      person's full_name, newest first — never a block filed against the
--      caller, never somebody else's
--   C. the blocked party sees nothing (list and raw SELECT)
--   D. unblock: the blocker can delete their own row; nobody can delete a row
--      they did not file (neither the blocked party nor a third member)
--   E. anon calls list_my_blocks() directly and gets zero rows, no crash
--   F. privileges: SECURITY DEFINER, pinned search_path, EXECUTE intact for anon
--      and authenticated (the "never REVOKE EXECUTE" rule — revoking segfaults
--      Postgres 17.6)
--
-- Run with:  supabase test db supabase/tests/database/36_user_blocks_unblock.test.sql
-- One transaction, rolled back. Fixtures use the `73600000-…` prefix and every
-- assertion is scoped to them.
-- ============================================================================

create extension if not exists pgtap with schema extensions;

begin;

set local search_path = public, extensions;

select plan(20);

-- ---------------------------------------------------------------------------
-- Fixtures (superuser, RLS bypassed).
--   ..01 member B (blocker)   ..02 member C   ..03 member D   ..04 member E
-- B blocks C (older) and D (newer). E blocks B. C blocks D.
-- ---------------------------------------------------------------------------
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, created_at, updated_at)
select u.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       't36-' || u.n || '@test.invalid', 'x', now(), now()
from (values
  ('73600000-0000-4000-8000-000000000001'::uuid, 1),
  ('73600000-0000-4000-8000-000000000002'::uuid, 2),
  ('73600000-0000-4000-8000-000000000003'::uuid, 3),
  ('73600000-0000-4000-8000-000000000004'::uuid, 4)
) as u(id, n);

insert into public.profiles (id, role, coach_id, full_name) values
  ('73600000-0000-4000-8000-000000000001', 'member', null, 'T36 Blocker'),
  ('73600000-0000-4000-8000-000000000002', 'member', null, 'T36 Casey'),
  ('73600000-0000-4000-8000-000000000003', 'member', null, 'T36 Dana'),
  ('73600000-0000-4000-8000-000000000004', 'member', null, 'T36 Eli')
on conflict (id) do update set full_name = excluded.full_name;

insert into public.user_blocks (blocker_id, blocked_id, created_at) values
  ('73600000-0000-4000-8000-000000000001', '73600000-0000-4000-8000-000000000002', now() - interval '2 days'),
  ('73600000-0000-4000-8000-000000000001', '73600000-0000-4000-8000-000000000003', now() - interval '1 day'),
  ('73600000-0000-4000-8000-000000000004', '73600000-0000-4000-8000-000000000001', now()),
  ('73600000-0000-4000-8000-000000000002', '73600000-0000-4000-8000-000000000003', now());

-- ---------------------------------------------------------------------------
-- A. Policies
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public' and tablename = 'user_blocks'
      and cmd = 'SELECT' and qual ilike '%blocker_id = auth.uid()%'),
  1,
  'user_blocks has a blocker-scoped SELECT policy');                                    -- 1

select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public' and tablename = 'user_blocks'
      and cmd = 'DELETE' and qual ilike '%blocker_id = auth.uid()%'),
  1,
  'user_blocks has a blocker-scoped DELETE policy (unblock)');                          -- 2

-- ---------------------------------------------------------------------------
-- B. list_my_blocks as the blocker
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '73600000-0000-4000-8000-000000000001', true);

select is(auth.uid(), '73600000-0000-4000-8000-000000000001'::uuid, 'identity: B');     -- 3

select is(
  (select count(*)::int from public.list_my_blocks()),
  2,
  'B lists exactly the two people B blocked');                                          -- 4

select is(
  (select array_agg(full_name order by blocked_at desc)::text from public.list_my_blocks()),
  '{"T36 Dana","T36 Casey"}',
  'names come back with the rows, newest block first');                                 -- 5

select ok(
  not exists (select 1 from public.list_my_blocks()
               where blocked_id = '73600000-0000-4000-8000-000000000004'),
  'a block filed AGAINST B (by E) is not in B''s list');                                -- 6

select is(
  (select count(*)::int from public.user_blocks where blocker_id::text like '73600000%'),
  2,
  'raw SELECT also shows B only B''s own rows');                                        -- 7

-- ---------------------------------------------------------------------------
-- C. The blocked party learns nothing
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', '73600000-0000-4000-8000-000000000002', true);

select ok(
  not exists (select 1 from public.list_my_blocks()
               where blocked_id = '73600000-0000-4000-8000-000000000001'),
  'C''s list holds only C''s own block, nothing about B');                              -- 8
select is(
  (select count(*)::int from public.list_my_blocks()),
  1,
  'C sees exactly the one block C filed');                                              -- 9
select is(
  (select count(*)::int from public.user_blocks
    where blocker_id = '73600000-0000-4000-8000-000000000001'),
  0,
  'C cannot SELECT the block B filed against C');                                       -- 10

-- ---------------------------------------------------------------------------
-- D. Unblock
-- ---------------------------------------------------------------------------
-- The blocked party cannot lift the block on themselves.
with d as (
  delete from public.user_blocks
   where blocker_id = '73600000-0000-4000-8000-000000000001'
     and blocked_id = '73600000-0000-4000-8000-000000000002'
  returning 1
)
select is((select count(*)::int from d), 0,
  'the blocked member cannot delete the block filed against them');                     -- 11

-- A third member cannot delete it either.
select set_config('request.jwt.claim.sub', '73600000-0000-4000-8000-000000000003', true);
with d as (
  delete from public.user_blocks
   where blocker_id = '73600000-0000-4000-8000-000000000001'
  returning 1
)
select is((select count(*)::int from d), 0,
  'an unrelated member cannot delete somebody else''s blocks');                         -- 12

-- B can, and only the row B targeted goes.
select set_config('request.jwt.claim.sub', '73600000-0000-4000-8000-000000000001', true);
with d as (
  delete from public.user_blocks
   where blocker_id = auth.uid()
     and blocked_id = '73600000-0000-4000-8000-000000000002'
  returning 1
)
select is((select count(*)::int from d), 1,
  'B unblocks C: exactly one row deleted');                                             -- 13

select is(
  (select array_agg(full_name)::text from public.list_my_blocks()),
  '{"T36 Dana"}',
  'after unblocking, only Dana remains in B''s list');                                  -- 14

-- B cannot remove the block E filed against B by naming it.
with d as (
  delete from public.user_blocks
   where blocker_id = '73600000-0000-4000-8000-000000000004'
     and blocked_id = auth.uid()
  returning 1
)
select is((select count(*)::int from d), 0,
  'B cannot delete the block E filed against B');                                       -- 15

reset role;
select is(
  (select count(*)::int from public.user_blocks
    where blocker_id = '73600000-0000-4000-8000-000000000004'),
  1,
  'E''s block on B is still there');                                                    -- 16

-- ---------------------------------------------------------------------------
-- E. anon, directly (the segfault path)
-- ---------------------------------------------------------------------------
set local role anon;
select set_config('request.jwt.claim.sub', '', true);

select ok(auth.uid() is null, 'identity: anon has no JWT subject');                     -- 17
select lives_ok(
  $$select * from public.list_my_blocks()$$,
  'anon calling list_my_blocks does not raise or crash');                               -- 18
select is(
  (select count(*)::int from public.list_my_blocks()),
  0,
  'anon gets zero rows');                                                               -- 19

reset role;

-- ---------------------------------------------------------------------------
-- F. Privileges and hardening
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int
     from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'list_my_blocks'
      and p.prosecdef
      and p.proconfig @> array['search_path=public']
      and has_function_privilege('anon', p.oid, 'EXECUTE')
      and has_function_privilege('authenticated', p.oid, 'EXECUTE')),
  1,
  'list_my_blocks is SECURITY DEFINER, pins search_path, keeps EXECUTE for anon+authenticated'); -- 20

select * from finish();

rollback;
