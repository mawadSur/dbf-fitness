-- ============================================================================
-- 20261201100000_sole_coach.sql
--
-- Product decision (2026-12-01): the app goes SINGLE-COACH. There is one coach,
-- Coach Haleem, and every member is his. Members no longer pick a coach.
--
-- This is a SWITCH, not a rewrite. The coach directory, choose_coach() and the
-- per-member coach_id column all stay exactly as they are, so the multi-coach
-- product can come back by clearing one setting:
--
--   * public.app_settings          a singleton row holding sole_coach_id (null = multi-coach)
--   * public.set_sole_coach()      admin / privileged-writer only: stores the setting and
--                                  backfills CONFIRMED members onto that coach (+ starter plan)
--   * public.sole_coach_id()       read-only: lets the client know which coach is "the" coach
--                                  (the app shows his bundled photo only for that id)
--   * handle_new_auth_user()       a sign-up whose email/phone is ALREADY confirmed is provisioned
--                                  coached by the sole coach, with the starter plan; an
--                                  unconfirmed one stays coachless until it confirms
--                                  (handle_auth_user_confirmed(), 20261201100100)
--   * list_coaches()               lists only the sole coach while one is set
--   * choose_coach()               refuses any other coach (coach_not_found) while one is set,
--                                  and never refuses the sole coach as coach_not_accepting
--
-- WHY CONFIRMATION GATES THE ROSTER. GoTrue writes auth.users at /signup time, before the
-- address is confirmed (and with enable_confirmations = true, the production setting, an
-- unconfirmed account never gets a session). Auto-assigning at INSERT would put every
-- throwaway or spoofed sign-up — with a full_name the client chose — onto the coach's
-- roster as a "needs tailoring" member. Before this migration such a row was coachless and
-- invisible to every coach, so the coach and plan now wait for the confirmed edge.
--
-- WHY accepting_members DOES NOT APPLY TO THE SOLE COACH. Sign-up provisioning and
-- set_sole_coach() assign him regardless of the toggle; if choose_coach() still honoured
-- it, a coachless member (freed by another coach's account deletion, say) would face a
-- picker whose only coach cannot be chosen while strangers kept being assigned to him.
--
-- HOW COACH ASSIGNMENT STAYS UNFORGEABLE. Nothing new is opened in
-- profiles_guard_privileged_columns(). Every coach_id write below goes through the
-- SAME sanctioned window choose_coach() uses (20260919153000): a SECURITY DEFINER
-- function owned by postgres sets the transaction-local `app.coach_choice_member` GUC
-- to the ONE member row it is about to write, does that write (and the
-- apply_starter_template() call, which checks the same GUC), and clears it. A bulk
-- `update ... where coach_id is null` would NOT pass the guard — the GUC names one
-- row — so set_sole_coach() deliberately walks the members one row at a time.
--
-- handle_new_auth_user() needs no window for the profile itself: it INSERTs the row,
-- and the guard is BEFORE UPDATE only. It does set the window around the starter
-- plan, exactly like choose_coach(). role and coach_id are still never read from
-- client-supplied raw_user_meta_data: coach_id comes from app_settings or is null.
--
-- "EFFECTIVE" SOLE COACH. The stored id only counts while that profile still has
-- role = 'coach' (app_sole_coach_id() below). Demoting the coach therefore drops the
-- app back to multi-coach behaviour instead of listing nobody and refusing everyone;
-- deleting the account clears the setting outright (on delete set null).
--
-- FUNCTION PRIVILEGES — common.md: `revoke all ... from public` ONLY. EXECUTE stays
-- with anon/authenticated on every SECURITY DEFINER function here; each one gates in
-- its body (set_sole_coach raises 42501 through assert_admin_caller(); sole_coach_id
-- returns null for anon). Both new definers are added to the crash-sweep catalog in
-- 17_validators_and_crash_sweep.test.sql, as common.md requires.
-- ============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. app_settings — one row of platform-wide switches
-- ---------------------------------------------------------------------------

-- `id boolean primary key check (id)` is the standard singleton idiom: the only legal
-- key is `true`, so a second row is a primary-key violation, not a convention.
create table if not exists public.app_settings (
  id            boolean     primary key default true,
  sole_coach_id uuid        references public.profiles (id) on delete set null,
  updated_at    timestamptz not null default now(),
  constraint app_settings_singleton check (id)
);

comment on table public.app_settings is
  'Platform-wide settings, exactly one row (id = true). No client policies: read only through SECURITY DEFINER functions (sole_coach_id(), list_coaches(), choose_coach(), handle_new_auth_user()) and written only by set_sole_coach().';
comment on column public.app_settings.sole_coach_id is
  'When set (and that profile still has role ''coach''), the app is single-coach: every member is assigned this coach, list_coaches() lists only them and choose_coach() refuses anyone else. NULL = the multi-coach directory. Cleared automatically if the coach''s account is deleted.';

insert into public.app_settings (id) values (true) on conflict (id) do nothing;

-- RLS on, no policies: a client reading the table directly gets zero rows. The table
-- grants are revoked too (defence in depth; this is a TABLE, so common.md's
-- function-EXECUTE rule does not apply), which turns a direct read into a clean 42501.
alter table public.app_settings enable row level security;
revoke all on table public.app_settings from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Reading the setting
-- ---------------------------------------------------------------------------

-- The internal read every function below shares. SECURITY INVOKER on purpose: it is
-- only meaningful inside a postgres-owned SECURITY DEFINER caller (which can read
-- app_settings); a client calling it directly has no table privilege and gets 42501,
-- which discloses nothing. It is not a definer, so it is outside the crash sweep's
-- scope and outside common.md's EXECUTE rule.
create or replace function public.app_sole_coach_id()
returns uuid
language sql
stable
set search_path = public
as $$
  select s.sole_coach_id
  from public.app_settings s
  join public.profiles c on c.id = s.sole_coach_id and c.role = 'coach'
  where s.id;
$$;

comment on function public.app_sole_coach_id() is
  'Internal: the EFFECTIVE sole coach (app_settings.sole_coach_id while that profile still has role ''coach''), or null. SECURITY INVOKER - only useful from inside the postgres-owned definers that read app_settings; clients use sole_coach_id().';

revoke all on function public.app_sole_coach_id() from public;

-- The client's view of the setting. The app uses it for exactly two things: to show
-- Coach Haleem's bundled photo on HIS avatar only (never on another coach's), and to
-- hide the "Change coach" action from a member who already has him.
--
-- An id is not a secret here — every authenticated member can already see the sole
-- coach's id through list_coaches() — but anon gets null, consistent with the
-- directory, which anon cannot read either.
create or replace function public.sole_coach_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select case when auth.uid() is null then null else public.app_sole_coach_id() end;
$$;

comment on function public.sole_coach_id() is
  'The platform''s sole coach (see app_settings.sole_coach_id) for an authenticated caller, or null when the app is multi-coach or the caller is anon. Read by src/features/coaching/api.ts fetchSoleCoachId().';

revoke all on function public.sole_coach_id() from public;

-- ---------------------------------------------------------------------------
-- 3. set_sole_coach() — the operator switch
-- ---------------------------------------------------------------------------

-- Turning it on:  select public.set_sole_coach('<coach uuid>');          -- backfill coachless members
--                 select public.set_sole_coach('<coach uuid>', true);    -- ...and move everyone else too
-- Turning it off: select public.set_sole_coach(null);
--
-- Gate: assert_admin_caller() (20260921130000) — the house gate for admin RPCs. It
-- returns for postgres / supabase_admin / service_role with no end user (SQL editor,
-- scripts) and for an admin end user (with its MFA rule), and raises 42501
-- admin_required for everyone else, anon included.
--
-- Backfill rules (returns how many members were assigned):
--   * every role = 'member' profile with NO coach whose auth.users row is confirmed (email
--     or phone) gets the sole coach and the starter plan (apply_starter_template is
--     idempotent: a member who already has a plan keeps it). An unconfirmed one is skipped,
--     for the reason in the header; handle_auth_user_confirmed() assigns them on confirmation
--   * p_move_existing = true ALSO moves members currently on a DIFFERENT coach. Their
--     plans are kept untouched (same as a choose_coach() switch: the plan row is not
--     re-parented), and they only get a starter plan if they had no plan at all
--   * p_move_existing = false (default) leaves other coaches' members where they are;
--     choose_coach() lets them move to the sole coach later, never anywhere else
--   * accepting_members is NOT consulted: the operator explicitly chose this coach, and
--     a backfill that silently skipped everyone because a toggle was off would be worse
--   * a null p_coach_id clears the setting and assigns nobody (multi-coach again);
--     nobody is un-assigned
--
-- Row by row on purpose: the guard's sanctioned window (app.coach_choice_member) names
-- ONE member, so each member gets their own window around their own UPDATE and
-- starter-plan call, exactly as if they had called choose_coach() themselves.
create or replace function public.set_sole_coach(p_coach_id uuid, p_move_existing boolean default false)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_member uuid;
  v_count  integer := 0;
begin
  perform public.assert_admin_caller();

  if p_coach_id is not null
     and not exists (select 1 from public.profiles p where p.id = p_coach_id and p.role = 'coach') then
    raise exception 'coach_not_found' using errcode = 'P0001';
  end if;

  -- Locks the singleton row for the rest of the transaction, so a concurrent sign-up
  -- (handle_new_auth_user takes FOR SHARE on it) waits and then sees the new value.
  update public.app_settings
     set sole_coach_id = p_coach_id,
         updated_at    = now()
   where id;

  if p_coach_id is null then
    return 0;
  end if;

  for v_member in
    select p.id
      from public.profiles p
     where p.role = 'member'
       and ((p.coach_id is null
             and exists (select 1 from auth.users u
                          where u.id = p.id
                            and coalesce(u.email_confirmed_at, u.phone_confirmed_at) is not null))
            or (coalesce(p_move_existing, false) and p.coach_id <> p_coach_id))
     order by p.id
       for update
  loop
    -- The guard trigger's one sanctioned window: this statement, this row.
    perform set_config('app.coach_choice_member', v_member::text, true);
    update public.profiles set coach_id = p_coach_id where id = v_member;
    perform public.apply_starter_template(v_member, p_coach_id);
    perform set_config('app.coach_choice_member', '', true);
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

comment on function public.set_sole_coach(uuid, boolean) is
  'Admin / privileged-writer switch for single-coach mode. Stores app_settings.sole_coach_id (null clears it). When set, assigns that coach + the starter plan to every coachless member whose auth.users row is confirmed (unconfirmed ones are assigned on confirmation by handle_auth_user_confirmed), and with p_move_existing also moves members of other coaches (keeping their plans). Returns the number of members assigned. Raises 42501 (via assert_admin_caller) for non-admins and P0001 coach_not_found when the target is not a coach.';

revoke all on function public.set_sole_coach(uuid, boolean) from public;

-- ---------------------------------------------------------------------------
-- 4. handle_new_auth_user() — sign-ups are provisioned onto the sole coach
-- ---------------------------------------------------------------------------

-- REPLACES handle_new_auth_user() from 20260919152100. Identical (same privileged-writer
-- early return, same name derivation, role still hard-coded 'member', same swallow-and-
-- warn failure mode) except for the marked sole-coach block:
--   * coach_id is the effective sole coach, read from app_settings — never from
--     raw_user_meta_data, which the client controls — and ONLY when the inserted row is
--     already confirmed (email_confirmed_at / phone_confirmed_at set). A /signup that still
--     has to confirm is provisioned coachless, exactly as before this migration; the
--     confirmation UPDATE is what assigns the coach (handle_auth_user_confirmed). GoTrue's
--     autoconfirm path also INSERTs unconfirmed and then UPDATEs, so it goes that way too.
--   * the confirmed columns are read through to_jsonb(new), not new.email_confirmed_at:
--     the pgTAP harnesses (01, 35) fire this function from temp tables that do not carry
--     every auth.users column, and a missing column must read as "unconfirmed" (the safe
--     answer), not raise and be swallowed into "no profile at all"
--   * a freshly inserted profile with a coach gets the starter plan, inside the same
--     sanctioned window choose_coach() uses. The profile row itself needs no window:
--     this is an INSERT, and profiles_guard_privileged_columns is BEFORE UPDATE only
--   * the starter plan is best-effort in its own sub-block: if it fails the member is
--     still provisioned (and still coached) — the coach sees an empty plan rather than
--     the person being unable to sign up
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name     text;
  v_coach    uuid;
  v_inserted integer;
begin
  -- Seed, migrations and service-role tooling author their own profiles rows
  -- (with roles this trigger is deliberately not allowed to choose).
  if public.is_privileged_writer() then
    return new;
  end if;

  -- profiles.full_name is NOT NULL with a length CHECK, so a sign-up that sent
  -- no metadata must still produce a valid row rather than failing the whole
  -- registration.
  v_name := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), '');
  if v_name is null then
    v_name := nullif(btrim(split_part(coalesce(new.email, ''), '@', 1)), '');
  end if;
  if v_name is null then
    v_name := 'New member';
  end if;
  v_name := left(v_name, 120);

  -- 20261201100000: single-coach mode, confirmed sign-ups only. FOR SHARE waits out an
  -- in-flight set_sole_coach() (which holds the row FOR UPDATE), so a sign-up racing the
  -- switch is either backfilled by it or reads the new value here — never neither.
  if coalesce(to_jsonb(new) ->> 'email_confirmed_at', to_jsonb(new) ->> 'phone_confirmed_at') is not null then
    perform 1 from public.app_settings where id for share;
    v_coach := public.app_sole_coach_id();
  end if;

  -- role is NOT taken from the client under any circumstances, and neither is
  -- coach_id: it is the server-side sole coach or null.
  insert into public.profiles (id, role, coach_id, full_name)
  values (new.id, 'member', v_coach, v_name)
  on conflict (id) do nothing;
  get diagnostics v_inserted = row_count;

  -- 20261201100000: the starter plan, as choose_coach() would have handed it out.
  if v_inserted > 0 and v_coach is not null then
    begin
      perform set_config('app.coach_choice_member', new.id::text, true);
      perform public.apply_starter_template(new.id, v_coach);
      perform set_config('app.coach_choice_member', '', true);
    exception
      when others then
        -- The sub-block's rollback also restores the GUC.
        raise warning 'handle_new_auth_user() could not apply the starter plan for %: %', new.id, sqlerrm;
    end;
  end if;

  return new;
exception
  when others then
    -- Never let profile provisioning break account creation: the client's
    -- upsert in app/(auth)/sign-up.tsx is still there as a fallback, and an
    -- auth account with no profile is recoverable while a failed signUp is
    -- confusing. Surfaced in the Postgres log for operators.
    raise warning 'handle_new_auth_user() could not provision a profile for %: %', new.id, sqlerrm;
    return new;
end;
$$;

comment on function public.handle_new_auth_user() is
  'AFTER INSERT ON auth.users: provisions public.profiles with role=''member'', coach_id = the effective sole coach (app_settings, 20261201100000) when the row is already email/phone-confirmed, else null (handle_auth_user_confirmed assigns it on confirmation), and a name derived from raw_user_meta_data.full_name (falling back to the email local part); with a sole coach it also applies the starter plan. role/coach_id are never read from client metadata. Skipped for privileged writers so supabase/seed.sql keeps authoring its own demo roles.';

revoke all on function public.handle_new_auth_user() from public;

-- The trigger itself is unchanged (20260919152100); `create or replace` above swaps
-- the body in place.

-- ---------------------------------------------------------------------------
-- 5. list_coaches() — only the sole coach while one is set
-- ---------------------------------------------------------------------------

-- REPLACES list_coaches() from 20260919153000. Same signature, same six columns, same
-- anon behaviour (zero rows), same ordering; two changes while a sole coach is set: the
-- directory is that one coach, and he is reported as accepting_members = true whatever
-- his own toggle says (choose_coach() does not apply it to him — see the header). The
-- pick screen (app/coach/pick.tsx) therefore needs no change to stay correct for a member
-- who has no coach yet: it offers Coach Haleem alone, selectable, never "not accepting".
--
-- SECURITY DEFINER because profiles' SELECT policy (self / own members / admin) hides
-- every other coach from a member. The projection is the whole security story: id,
-- full_name and the coach's own directory copy — never email, never coach_id chains,
-- never another member's identity. member_count is an aggregate, so it discloses a
-- count, not a roster.
create or replace function public.list_coaches()
returns table (
  coach_id uuid,
  full_name text,
  bio text,
  specialties text[],
  accepting_members boolean,
  member_count integer
)
language sql
stable
security definer
set search_path = public
as $$
  select
    p.id,
    p.full_name,
    cp.bio,
    coalesce(cp.specialties, '{}'::text[]),
    case when sole.id is not null then true else coalesce(cp.accepting_members, true) end,
    (
      select count(*)
      from public.profiles m
      where m.coach_id = p.id and m.role = 'member'
    )::integer
  from public.profiles p
  left join public.coach_profiles cp on cp.coach_id = p.id
  cross join lateral (select public.app_sole_coach_id() as id) sole
  where auth.uid() is not null
    and p.role = 'coach'
    and (sole.id is null or p.id = sole.id)
  order by p.full_name;
$$;

comment on function public.list_coaches() is
  'The coach directory: one row per profiles.role = ''coach'' (admins excluded), ordered by full_name, with the coach''s own bio/specialties/accepting_members and a count of their members. While a sole coach is set (app_settings, 20261201100000) only that coach is listed, always as accepting_members = true. Authenticated callers only; anon gets zero rows.';

revoke all on function public.list_coaches() from public;

-- ---------------------------------------------------------------------------
-- 6. choose_coach() — nobody but the sole coach while one is set
-- ---------------------------------------------------------------------------

-- REPLACES choose_coach() from 20260921113000 (starter plans). Unchanged except for the
-- two marked checks: while a sole coach is set, any other target is `coach_not_found` —
-- the same P0001 code mapChooseCoachError() already maps, and the honest answer, since
-- list_coaches() no longer lists that coach either. It sits before the target lookup so
-- it also covers "re-choose the coach I already have" for a member still on an old coach:
-- in single-coach mode the only move left is onto the sole coach. And that move is never
-- refused as coach_not_accepting: sign-up and set_sole_coach() ignore the toggle for him,
-- so honouring it here would only strand coachless members (header).
create or replace function public.choose_coach(p_coach_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller       uuid := auth.uid();
  v_caller_role  text;
  v_current      uuid;
  v_target_role  text;
  v_accepting    boolean;
  v_sole         uuid;
begin
  if v_caller is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;

  select p.role, p.coach_id
    into v_caller_role, v_current
    from public.profiles p
   where p.id = v_caller;

  if v_caller_role is distinct from 'member' then
    raise exception 'not_a_member' using errcode = 'P0001';
  end if;

  if p_coach_id is null then
    raise exception 'coach_not_found' using errcode = 'P0001';
  end if;

  -- 20261201100000: single-coach mode.
  v_sole := public.app_sole_coach_id();
  if v_sole is not null and p_coach_id <> v_sole then
    raise exception 'coach_not_found' using errcode = 'P0001';
  end if;

  select p.role, coalesce(cp.accepting_members, true)
    into v_target_role, v_accepting
    from public.profiles p
    left join public.coach_profiles cp on cp.coach_id = p.id
   where p.id = p_coach_id;

  if v_target_role is distinct from 'coach' then
    raise exception 'coach_not_found' using errcode = 'P0001';
  end if;

  if v_current is not null and v_current = p_coach_id then
    return;
  end if;

  -- 20261201100000: the sole coach is exempt (v_sole is p_coach_id whenever it is set).
  if not v_accepting and v_sole is null then
    raise exception 'coach_not_accepting' using errcode = 'P0001';
  end if;

  -- The guard trigger's one sanctioned window: this statement, this row.
  perform set_config('app.coach_choice_member', v_caller::text, true);
  update public.profiles set coach_id = p_coach_id where id = v_caller;
  -- D1b.4: still inside the window, so apply_starter_template() can prove the
  -- call came from here. A member who already has a plan keeps it.
  perform public.apply_starter_template(v_caller, p_coach_id);
  perform set_config('app.coach_choice_member', '', true);
end;
$$;

comment on function public.choose_coach(uuid) is
  'A member assigns themselves to a coach who is accepting members. Writes only the caller''s own profiles.coach_id, through the single sanctioned window in profiles_guard_privileged_columns, and hands a plan-less member the starter plan. While a sole coach is set (20261201100000) every other target is refused as coach_not_found, and the sole coach himself is never refused as coach_not_accepting. Raises P0001 not_authenticated / not_a_member / coach_not_found / coach_not_accepting. A malformed p_coach_id never reaches the body: PostgreSQL raises 22P02 during argument coercion, which the client maps onto coach_not_found. A coach with no coach_profiles row counts as accepting (coalesce(..., true)) - accepting_members is an opt-out.';

revoke all on function public.choose_coach(uuid) from public;

comment on column public.coach_profiles.accepting_members is
  'When false the coach is hidden from nobody but cannot be newly chosen: choose_coach() raises coach_not_accepting. A member who already has this coach keeps them. Ignored for the sole coach while single-coach mode is on (20261201100000): list_coaches() reports him as accepting and choose_coach(), sign-up provisioning and set_sole_coach() all assign him regardless.';

commit;
