-- ============================================================================
-- 20261201100100_sole_coach_provisioning.sql
--
-- Two production guarantees single-coach mode (20261201100000) depends on. Kept out of
-- that file only for the 500-line limit; read the two together.
--
-- 1. handle_auth_user_confirmed() — the sole coach + starter plan arrive on CONFIRMATION.
--    handle_new_auth_user() now provisions an unconfirmed sign-up coachless (see the
--    20261201100000 header: GoTrue writes auth.users at /signup, before the address is
--    proven, and a spam / spoofed sign-up must not land on the coach's roster). This
--    AFTER UPDATE trigger is the other half: on the unconfirmed -> confirmed edge it hands
--    a still-coachless member the effective sole coach and the starter plan, through the
--    same one-row app.coach_choice_member window choose_coach() and set_sole_coach() use.
--    It also covers GoTrue's autoconfirm path (enable_confirmations = false), which INSERTs
--    the user unconfirmed and then UPDATEs email_confirmed_at in the same transaction.
--
--    It never moves anybody: a member who already has a coach (chosen, or assigned at a
--    confirmed INSERT) is left alone, and with no sole coach set it does nothing at all —
--    multi-coach sign-ups still pick a coach in the app. Privileged writers are NOT
--    skipped (unlike the INSERT trigger): the seed never updates confirmation, and an
--    operator confirming a user by hand in the SQL editor should get the same result GoTrue
--    would. Same swallow-and-warn failure mode as handle_new_auth_user(): a failed
--    assignment must never fail the confirmation itself; set_sole_coach() re-run is the
--    operator's repair (it backfills every confirmed coachless member).
--
-- 2. The starter template ships with the migrations. apply_starter_template() silently
--    returns null when no plan_templates row has is_starter, and until now the only
--    INSERT of one was in supabase/seed.sql — which production never runs
--    (docs/deploy/production.md A3). So in production every auto-assigned member got the
--    coach and NO plan: an "awaiting plan" home with none of Coach Haleem's exercise
--    photos. The document below is the seed's, verbatim, and the insert is guarded the
--    same way, so on a local `db reset` this runs first and the seed's insert becomes a
--    no-op (supabase/seed.sql needs no edit). An operator who already created a starter
--    by hand keeps theirs: plan_templates_one_starter_idx allows one, and this skips.
--
-- FUNCTION PRIVILEGES — common.md: `revoke all ... from public` only. The new function is
-- a TRIGGER function, so it is outside the 17_validators_and_crash_sweep catalog (that
-- sweep covers non-trigger SECURITY DEFINER functions; a client cannot call a trigger
-- function directly).
-- ============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. Confirmation assigns the sole coach
-- ---------------------------------------------------------------------------

-- Confirmed = email_confirmed_at OR phone_confirmed_at, matching GoTrue's own generated
-- auth.users.confirmed_at. Read through to_jsonb() for the same reason as
-- handle_new_auth_user(): the pgTAP harness fires this from a temp table shaped like the
-- columns it needs, and a missing column must read as "unconfirmed", never raise.
create or replace function public.handle_auth_user_confirmed()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old    jsonb := to_jsonb(old);
  v_new    jsonb := to_jsonb(new);
  v_coach  uuid;
  v_member uuid;
begin
  -- Only the unconfirmed -> confirmed edge. A second factor confirming later (phone after
  -- email), or GoTrue re-stamping the column, is not a new sign-up.
  if coalesce(v_old ->> 'email_confirmed_at', v_old ->> 'phone_confirmed_at') is not null
     or coalesce(v_new ->> 'email_confirmed_at', v_new ->> 'phone_confirmed_at') is null then
    return new;
  end if;

  -- Same lock order as handle_new_auth_user() and set_sole_coach(): the settings row
  -- first (FOR SHARE waits out an in-flight switch), then the profile row.
  perform 1 from public.app_settings where id for share;
  v_coach := public.app_sole_coach_id();
  if v_coach is null then
    return new;
  end if;

  select p.id into v_member
    from public.profiles p
   where p.id = new.id and p.role = 'member' and p.coach_id is null
     for update;
  if v_member is null then
    return new;
  end if;

  -- The guard trigger's one sanctioned window: this statement, this row.
  perform set_config('app.coach_choice_member', v_member::text, true);
  update public.profiles set coach_id = v_coach where id = v_member;
  perform public.apply_starter_template(v_member, v_coach);
  perform set_config('app.coach_choice_member', '', true);

  return new;
exception
  when others then
    -- The block's rollback also restores the GUC and undoes a half-done assignment.
    raise warning 'handle_auth_user_confirmed() could not assign the sole coach to %: %', new.id, sqlerrm;
    return new;
end;
$$;

comment on function public.handle_auth_user_confirmed() is
  'AFTER UPDATE OF email_confirmed_at, phone_confirmed_at ON auth.users: on the unconfirmed -> confirmed edge, assigns a still-coachless member the effective sole coach (app_settings) and the starter plan, through the app.coach_choice_member window. Never moves a member who has a coach; does nothing in multi-coach mode; never fails the confirmation. Pairs with handle_new_auth_user(), which leaves unconfirmed sign-ups coachless (20261201100000).';

revoke all on function public.handle_auth_user_confirmed() from public;

drop trigger if exists handle_auth_user_confirmed on auth.users;
create trigger handle_auth_user_confirmed
  after update of email_confirmed_at, phone_confirmed_at on auth.users
  for each row execute function public.handle_auth_user_confirmed();

-- ---------------------------------------------------------------------------
-- 2. The starter template, for databases that never see supabase/seed.sql
-- ---------------------------------------------------------------------------

-- Verbatim from supabase/seed.sql (keep the two in step if either is edited). Its
-- exercise_keys are the ones Coach Haleem's bundled photos cover
-- (src/features/exercises/photos.ts). plan_templates_validate() runs
-- plan_draft_normalize() on it at insert, so a malformed document fails the migration
-- loudly rather than reaching a member.
insert into public.plan_templates (title, description, is_starter, template)
select
  'Foundations - Month 1',
  'A three-day bodyweight starter your coach will tailor to you.',
  true,
  jsonb_build_object(
    'title', 'Foundations - Month 1',
    'description', 'A three-day bodyweight starter your coach will tailor to you.',
    'days', jsonb_build_array(
      jsonb_build_object(
        'id', null, 'day_number', 1,
        'block_name', 'Cardio in Place — Foundation & Technique',
        'duration_minutes', 25,
        'exercises', jsonb_build_array(
          jsonb_build_object('id', null, 'position', 0, 'name', 'High Knees',
            'exercise_key', 'high-knees', 'image_key', 'high-knees',
            'detail', 'Drive the knees to hip height, stay light on the feet.',
            'video_url', null,
            'prescription', jsonb_build_object('mode', 'seconds', 'sets', 3, 'seconds', 30, 'rest_seconds', 30)),
          jsonb_build_object('id', null, 'position', 1, 'name', 'Burpees',
            'exercise_key', 'burpee', 'image_key', 'burpee',
            'detail', 'Step back instead of jumping if you need to.',
            'video_url', null,
            'prescription', jsonb_build_object('mode', 'reps', 'sets', 3, 'reps_min', 5, 'rest_seconds', 45)),
          jsonb_build_object('id', null, 'position', 2, 'name', 'Mountain Climbers',
            'exercise_key', 'mountain-climber', 'image_key', 'mountain-climber',
            'detail', 'Hips low, shoulders stacked over the wrists.',
            'video_url', null,
            'prescription', jsonb_build_object('mode', 'seconds', 'sets', 3, 'seconds', 30, 'rest_seconds', 30)))),
      jsonb_build_object(
        'id', null, 'day_number', 2,
        'block_name', 'Lower Body — Foundation & Technique',
        'duration_minutes', 30,
        'exercises', jsonb_build_array(
          jsonb_build_object('id', null, 'position', 0, 'name', 'Bodyweight Squats',
            'exercise_key', 'bodyweight-squat', 'image_key', 'bodyweight-squat',
            'detail', 'Sit back into the hips, knees tracking over the toes.',
            'video_url', null,
            'prescription', jsonb_build_object('mode', 'range', 'sets', 3, 'reps_min', 10, 'reps_max', 12, 'rest_seconds', 60)),
          jsonb_build_object('id', null, 'position', 1, 'name', 'Walking Lunges',
            'exercise_key', 'walking-lunge', 'image_key', 'walking-lunge',
            'detail', 'Count the reps per leg, not in total.',
            'video_url', null,
            'prescription', jsonb_build_object('mode', 'per_side', 'sets', 3, 'reps_min', 10, 'rest_seconds', 60)),
          jsonb_build_object('id', null, 'position', 2, 'name', 'Plank Hold',
            'exercise_key', 'plank', 'image_key', 'plank',
            'detail', 'Ribs down, glutes on — stop the set when the hips sag.',
            'video_url', null,
            'prescription', jsonb_build_object('mode', 'seconds', 'sets', 3, 'seconds', 45, 'rest_seconds', 45)))),
      jsonb_build_object(
        'id', null, 'day_number', 3,
        'block_name', 'Upper Body — Foundation & Technique',
        'duration_minutes', 25,
        'exercises', jsonb_build_array(
          jsonb_build_object('id', null, 'position', 0, 'name', 'Push-Ups',
            'exercise_key', 'push-up', 'image_key', 'push-up',
            'detail', 'Hands under the shoulders; drop to the knees to keep the range.',
            'video_url', null,
            'prescription', jsonb_build_object('mode', 'range', 'sets', 3, 'reps_min', 8, 'reps_max', 10, 'rest_seconds', 60)),
          jsonb_build_object('id', null, 'position', 1, 'name', 'Plank Hold',
            'exercise_key', 'plank', 'image_key', 'plank',
            'detail', 'Ribs down, glutes on — stop the set when the hips sag.',
            'video_url', null,
            'prescription', jsonb_build_object('mode', 'seconds', 'sets', 3, 'seconds', 45, 'rest_seconds', 45)),
          jsonb_build_object('id', null, 'position', 2, 'name', 'Burpees',
            'exercise_key', 'burpee', 'image_key', 'burpee',
            'detail', 'Finish the session with something that raises the heart rate.',
            'video_url', null,
            'prescription', jsonb_build_object('mode', 'amrap', 'seconds', 120))))
    ))
where not exists (select 1 from public.plan_templates where is_starter);

commit;
