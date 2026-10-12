-- ============================================================================
-- 20261012110000_user_blocks_unblock.sql
--
-- "BLOCKED PEOPLE" ON PROFILE: list your blocks, with names, and unblock.
--
-- RLS audit of public.user_blocks (20260919130000) for this screen:
--   * SELECT  user_blocks_select_blocker  using (blocker_id = auth.uid())   -- present
--   * DELETE  user_blocks_delete_blocker  using (blocker_id = auth.uid())   -- present
-- So the blocker can already read and delete ONLY their own rows, and the
-- blocked party can do neither (they never learn they were blocked). No policy
-- is added or changed here; pgTAP 36 pins both directions so a later migration
-- cannot quietly widen them.
--
-- What IS missing is a NAME. profiles RLS is self-or-coach, and the only window
-- members have onto each other's names is public.get_group_roster() — which,
-- correctly, EXCLUDES anyone the caller blocked. So a list of blocks could only
-- show raw uuids. public.list_my_blocks() is the same narrow window as the
-- roster (id + full_name, nothing else), scoped to people the caller has
-- blocked: names the caller has already seen in a roster, never an email,
-- role, coach or avatar.
--
-- Unblocking stays a plain DELETE on user_blocks through the existing policy;
-- no RPC is needed for it.
--
-- Privilege model (see 20260921150000 and common.md, "NEVER REVOKE EXECUTE"):
--   * `revoke all ... from public` ONLY — anon/authenticated keep the EXECUTE
--     Supabase's default privileges grant (revoking it segfaults PG 17.6).
--   * SECURITY DEFINER, `set search_path = public`, gated in the BODY: anon gets
--     zero rows, never an error.
--
-- ADDITIVE. No earlier migration is edited and no existing row is touched.
-- ============================================================================

create or replace function public.list_my_blocks()
returns table (blocked_id uuid, full_name text, blocked_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select b.blocked_id, p.full_name, b.created_at
  from public.user_blocks b
  join public.profiles p on p.id = b.blocked_id
  where auth.uid() is not null
    and b.blocker_id = auth.uid()
  order by b.created_at desc, b.blocked_id;
$$;

comment on function public.list_my_blocks() is
  'The caller''s own blocks, newest first, with the blocked person''s full_name (the same id + name window as get_group_roster, which excludes blocked people and so cannot name them). Zero rows for anon. Unblock is a DELETE on user_blocks via user_blocks_delete_blocker.';

revoke all on function public.list_my_blocks() from public;
grant execute on function public.list_my_blocks() to anon, authenticated;
