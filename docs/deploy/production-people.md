# DBF Fitness — production runbook, part 2: people, demo class, scheduled work

Split out of [`production.md`](production.md) to keep each file under 500 lines. Section numbers
are unchanged, so every "§A9", "§A10" and "§A11" reference still means the section below. Run these
after `production.md` §A1–§A8 and before §A12.

---

## A9. Create the real people — [OWNER] + SQL

Production gets **no seed data**. Create accounts deliberately, in this order.

**Step 1 — create the auth users.** Either have each person sign up in the app and confirm their
email (preferred), or create them in Dashboard → Authentication → Users → *Add user* with
"Auto Confirm User" ticked. Note each user's UUID.

**The app is single-coach.** There is one coach, **Coach Haleem**, and every member is his
(`supabase/migrations/20261201100000_sole_coach.sql`). The app's bundled coach photos are shown
only for the account named by `app_settings.sole_coach_id`, so create Haleem first and switch the
mode on before anyone else signs up. Do not create any other coach accounts.

**Step 2 — promote staff and switch on single-coach mode.** In the SQL editor (runs as
`postgres`, which is the only role allowed to change roles):

```sql
-- the first admin
update public.profiles set role = 'admin'
 where id = '{{ADMIN_USER_UUID}}';

-- Coach Haleem: the one coach
update public.profiles set role = 'coach', full_name = 'Coach Haleem'
 where id = '{{HALEEM_UUID}}';

-- his directory entry (bio <= 500 chars). accepting_members is ignored for the sole coach.
insert into public.coach_profiles (coach_id, bio, specialties, accepting_members)
values ('{{HALEEM_UUID}}', '{{HALEEM_BIO}}', array['{{SPECIALTY_1}}'], true)
on conflict (coach_id) do update
  set bio = excluded.bio, specialties = excluded.specialties,
      accepting_members = excluded.accepting_members;

-- switch the app to single-coach mode. `true` also moves members already on any other coach;
-- every confirmed member gets Haleem + the starter plan. Returns how many were assigned.
select public.set_sole_coach('{{HALEEM_UUID}}', true);

select sole_coach_id from public.app_settings;                     -- [VERIFY] = {{HALEEM_UUID}}
select id, role, full_name, coach_id from public.profiles order by role;   -- [VERIFY]
```

**Step 3 — members get Haleem automatically.** Do not attach members by hand:

- A new sign-up is assigned Haleem and the starter plan **when they confirm their email**
  (unconfirmed sign-ups stay coachless and off his roster, by design).
- An account created in the Dashboard with "Auto Confirm User" is assigned the same way.
- To pick up anyone who slipped through (for example a member whose profile was created before
  the switch), re-run `select public.set_sole_coach('{{HALEEM_UUID}}', true);` — it is idempotent
  and only touches members not already on Haleem.

> **Warning:** never run `update public.profiles set coach_id = ...` by hand in single-coach mode.
> The SQL editor runs as `postgres`, which bypasses the coach-assignment guard, so the statement
> succeeds silently — but it skips the starter plan, and pointing a member at any coach other than
> Haleem leaves them with a "Change coach" button that opens a picker listing only Haleem.

**Step 4 — mark a member as paid.** `subscriptions` is writable only by `service_role`/`postgres`
— the app can never write it. One row per member:

```sql
insert into public.subscriptions
  (member_id, status, current_period_end, cancel_at_period_end, provider, provider_ref)
values
  ('{{MEMBER_UUID}}', 'active', now() + interval '30 days', false, 'manual', '{{RECEIPT_REF}}')
on conflict (member_id) do update
  set status = excluded.status,
      current_period_end = excluded.current_period_end,
      cancel_at_period_end = excluded.cancel_at_period_end,
      provider_ref = excluded.provider_ref,
      updated_at = now();
```

Access rules this drives (single source of truth, `20260919150000_subscriptions_and_live_access.sql`):
`active` while `now() <= current_period_end`; then a **10-day grace period** while the status is
`active`/`past_due`; then locked. `canceled` gets no grace. Coaches and admins always have access.

**Step 5 — the store-review demo accounts.** Both stores need working credentials that stay alive.
There is **no separate demo coach**: the reviewer's coach login is Haleem's account
(`{{DEMO_COACH_EMAIL}}` = Haleem's sign-in, or a password you rotate after review), because a second
coach would contradict the single-coach app the reviewer is looking at. Create the demo member
**after** Step 2 by signing up and confirming the email, so it is assigned Haleem and the starter
plan automatically; then:

```sql
-- demo member: name + a long membership. Do NOT set coach_id here (see the Step 3 warning).
update public.profiles set full_name = 'DBF Demo Member'
 where id = '{{DEMO_MEMBER_UUID}}';
select coach_id = '{{HALEEM_UUID}}' as on_haleem from public.profiles
 where id = '{{DEMO_MEMBER_UUID}}';                                -- [VERIFY] true
insert into public.subscriptions (member_id, status, current_period_end, provider)
values ('{{DEMO_MEMBER_UUID}}', 'active', now() + interval '365 days', 'manual')
on conflict (member_id) do update set current_period_end = excluded.current_period_end,
                                      status = 'active', updated_at = now();
```

`TODO_OWNER:` also give the demo member a workout plan, a diet plan and a group so no screen is
empty, and schedule a recurring demo live class (§A11) — a reviewer who finds an empty app or a
class they cannot join rejects the build (Apple Guideline 2.1).
**Set a calendar reminder to renew the demo membership before it expires.**

## A10. A daily demo live class — [OWNER]

```sql
insert into public.live_classes (id, coach_id, title, starts_at, status)
values (gen_random_uuid(), '{{HALEEM_UUID}}', 'Demo class for app review',
        date_trunc('day', now()) + interval '{{DEMO_CLASS_HOUR}} hours', 'scheduled');
```

`TODO_OWNER:` confirm the exact `live_classes` columns in
`supabase/migrations/20260919114451_live_classes_schema.sql` before running this — the insert above
is a template, not a verified statement (**UNVERIFIED**). Either create the class in the coach UI
instead (safer), or schedule a daily insert.

## A11. Scheduled work — [RUN]

Class reminders are driven every minute from the database, not from an external scheduler. The
work is split in two: `enqueue_live_class_reminders_tick()` queues the reminders, and
`drain_notifications_tick()` POSTs to the `notification-drain` Edge Function through `pg_net`,
fire-and-forget (the drain is idempotent — leases plus dedupe — so a lost response costs at most
one lease period).

The service-role key lives in **Supabase Vault**, never inline in the cron command: a cron
definition is readable by anyone with SQL access.

**The migration already does almost all of this.** `supabase/migrations/20260921142000_notification_scheduling.sql`
(applied by the `supabase db push` in §A3) creates `pg_net` and `pg_cron`, defines
`public.notification_setting(text)`, `public.drain_notifications_tick()` and
`public.enqueue_live_class_reminders_tick()`, and — when `pg_cron` is available — calls
`public.schedule_notification_jobs()`, which idempotently (re)creates two every-minute jobs,
`dbf-notification-drain` and `dbf-live-class-reminders`.

**The only thing left is owner input: the two Vault secrets.** Until they exist, each tick logs
`notification drain is not configured` and returns — deliberately a no-op, not an error, so an
unwired environment does not log a failure every minute.

```sql
-- [OWNER] Both values come from your own project. Run once, as the service role.
select vault.create_secret(
  'https://{{SUPABASE_PROJECT_REF}}.supabase.co/functions/v1/notification-drain',
  'notification_drain_url');
select vault.create_secret('{{SUPABASE_SERVICE_ROLE_KEY}}', 'notification_service_role_key');
```

The secret **names are fixed** — `notification_setting()` looks them up by exactly
`notification_drain_url` and `notification_service_role_key`. A typo is silent: the tick treats a
missing secret as "not configured".

```sql
-- [VERIFY]
select jobname, schedule, active from cron.job
 where jobname in ('dbf-notification-drain', 'dbf-live-class-reminders');   -- expect 2 active rows
select name from vault.secrets
 where name in ('notification_drain_url', 'notification_service_role_key'); -- expect 2 rows
-- After a minute, confirm requests are actually going out:
select id, created from net._http_response order by created desc limit 5;
```

If `cron.job` is empty (for example `pg_cron` was not yet enabled when the migration ran), re-run
the scheduler by hand — it is idempotent and unschedules by name first:

```sql
select public.schedule_notification_jobs();
```

> A previous revision of this section said `pg_cron`, `pg_net` and Vault were "**not** set up by
> any migration in this repo today". That was true at commit `020fa7c` and false on `main`:
> `grep -l 'pg_cron\|vault\|pg_net' supabase/migrations/*.sql` matches
> `20260921142000_notification_scheduling.sql`. Re-verify with that grep rather than trusting
> either statement.

Transcription is triggered by the coach's upload flow calling `transcribe-recording`, not by a
schedule.

