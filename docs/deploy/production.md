# DBF Fitness — production deployment runbook (DRAFT)

> Exact commands, in order, to take DBF Fitness 2.0.0 from this repo to the App Store and Google
> Play as an **update of the legacy DBFfitness LLC apps** (iOS `dev.DBFFitness`, app id
> 6754617123; Android `com.dbffitness.app`). Every step is marked:
>
> - **[OWNER]** — needs something only the owner has (an account, a card, a key, a decision).
> - **[RUN]** — a command anyone with the repo and the credentials can run.
> - **[VERIFY]** — a check that must pass before moving on.
>
> `{{PLACEHOLDER}}` / `TODO_OWNER:` = never invent these values.
>
> **Rewritten 2026-10-12** for the owner decisions: production Supabase is a **new project in a
> different Supabase account** from the one this machine's CLI is logged into; Expo/EAS stays under
> owner **`kjjungle0`** (project id `acb60519-34ed-4281-aa4f-55751ce4f3b9`); payments are
> **RevenueCat in-app subscriptions**; **Sentry** ships.
>
> Nothing here is destructive to local development: this runbook only touches the cloud projects.

**Recount before every deploy — counts written in docs go stale.** An earlier revision listed
"4 Edge Functions" and would have silently skipped `notification-drain`.

```bash
ls supabase/migrations/*.sql | wc -l                 # 31 on release/v2 (2026-10-12), plus the 20261012* files
ls -d supabase/functions/*/ | grep -v _shared        # every one of these gets deployed in A8
grep -rho 'EXPO_PUBLIC_[A-Z_]*' src app | sort -u    # compare with the B2 table
```

---

# A. Supabase Cloud (new project, separate account)

## A1. Create the project — [OWNER]

1. Sign in to https://supabase.com/dashboard with **the production Supabase account** (not the
   account the build team's CLI uses for staging). `TODO_OWNER:` name the account/organization.
2. **New project**: name `dbf-fitness-prod`; generate a database password and keep it in the
   owner's password manager.
3. **Region:** `{{SUPABASE_REGION}}` — permanent; quoted in the Privacy Policy §11.
4. **Plan:** Pro or above. Free projects pause after a week of inactivity and have no automatic
   backups; Pro includes daily backups with 7-day retention, PITR as an add-on
   (https://supabase.com/pricing — re-verify). Write the retention down: Privacy Policy §7 and the
   support page quote it.
5. Copy the **project ref** (`{{SUPABASE_PROJECT_REF}}`), the **anon key** and the **service_role
   key** (Settings → API). The service_role key never goes in `eas.json`, the app, or git.

## A2. Link the CLI to the other account — [RUN]

The CLI holds one login at a time. Switch to the production account explicitly, and switch back
afterwards so a later staging command does not hit production:

```bash
supabase logout                                   # drops the staging-account token on this machine
supabase login                                    # browser login AS THE PRODUCTION ACCOUNT
# (or, non-interactively: export SUPABASE_ACCESS_TOKEN=<token from the production account>)
supabase projects list                            # [VERIFY] dbf-fitness-prod is listed
supabase link --project-ref {{SUPABASE_PROJECT_REF}}
```

[VERIFY] `cat supabase/.temp/project-ref` prints the production ref before every command below.

## A3. Push the schema — without seed — [RUN]

```bash
supabase migration list                           # [VERIFY] remote is empty
supabase db push                                  # every file in supabase/migrations/, NO seed
supabase migration list                           # [VERIFY] every local file applied remotely
```

**Never run `supabase db reset` against production, never pass `--include-seed`.**
`supabase/seed.sql` contains demo people and classes.

[VERIFY] in the SQL editor:

```sql
select count(*) from public.profiles;                      -- expect 0
select tablename, rowsecurity from pg_tables
 where schemaname='public' order by 1;                     -- rowsecurity = true everywhere
select proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='public' and proname in
 ('subscription_grace_days','get_subscription_state','has_live_access','can_join_live_class');
```

## A4. Auth settings — [OWNER] + Dashboard

| Setting | Production value | Why |
|---|---|---|
| Email provider | **Enabled** | the only sign-in method |
| **Confirm email** | **On** | local `config.toml` has it off; production must not |
| Minimum password length | **`{{MIN_PASSWORD_LENGTH}}`**, at least **10** (local config.toml and the app also use 10 + letters and digits) | `TODO_OWNER: confirm` |
| Password requirements | letters + digits at least; **leaked-password protection On** | |
| Sign-ups | **Enabled** (members self-register; RevenueCat needs an account to attach the purchase to) | |
| Phone / OAuth providers | Off | not implemented |
| **MFA (TOTP)** | enabled for enrollment; **admin policy is an owner decision** — the admin RPCs demand `aal2` only from an admin who already has a verified factor (`public.admin_mfa_required()`) | `TODO_OWNER:` decide whether TOTP is mandatory for admins |
| JWT expiry | default (1 h), refresh rotation on | |

**URL Configuration:** Site URL `{{SITE_URL}}`; redirect allow-list `dbf://`, `dbf://*` (scheme in
`app.json`) and `{{SITE_URL}}/**`.

**SMTP:** Authentication → Emails → custom SMTP (`{{EMAIL_PROVIDER}}`); the built-in sender is
rate-limited (a handful of emails per hour for the whole project) and not for production: with
Confirm email on, every sign-up and every password reset needs an email. Sender "DBF Fitness",
from `support@dbf-fitness.com` or `noreply@{{EMAIL_DOMAIN}}`. After switching to custom SMTP,
raise Authentication → Rate Limits → "emails sent per hour" to a level the provider allows.

**Email templates — the app types a 6-digit code, it does not follow links.** Password reset
(`app/(auth)/forgot-password.tsx`) and sign-up confirmation (`app/(auth)/verify-email.tsx`) ask
the member for the code from the email, so the templates MUST print `{{ .Token }}`. The hosted
defaults only contain a link (`{{ .ConfirmationURL }}`); left as they are, nobody can reset a
password or finish signing up in the app.

| Authentication → Email Templates | Subject | Body |
|---|---|---|
| **Confirm signup** | `Your DBF Fitness confirmation code` | paste `supabase/templates/confirmation.html` — must contain `{{ .Token }}` |
| **Reset Password** | `Your DBF Fitness password reset code` | paste `supabase/templates/recovery.html` — must contain `{{ .Token }}` |

Keep the bodies in step with `supabase/templates/*.html` (local dev reads those through
`[auth.email.template.*]` in `config.toml`).

**OTP settings** (Authentication → Providers → Email, or Sign In / Providers → Email):

| Setting | Production value | Why |
|---|---|---|
| Email OTP length | **6** | the app's code field accepts exactly 6 digits (`EMAIL_CODE_LENGTH`) |
| Email OTP expiration | **3600 s** (1 h) or shorter, never above 86400 | long enough to switch to the mail app and back; the app tells an expired code to request a new one |
| Minimum interval between emails | **60 s** | matches the app's "Resend code in 60s" cooldown; GoTrue's own floor still applies |

[VERIFY] on a phone with a real address: (1) sign up → "Confirm your email" → the email shows a
6-digit code → typing it lands in the app, with no Terms re-prompt; (2) sign out → **Forgot
password?** → the code arrives → new password → lands in the app; signing in with the new
password works and the old one does not; (3) **Resend code** stays disabled for 60 s.

## A5. Realtime (private presence channels) — [VERIFY]

```sql
select policyname, cmd from pg_policies
 where schemaname='realtime' and tablename='messages' order by 1;
```

Expect the policies from `20260919140000_realtime_presence_authorization.sql`; if empty, run
`select public.apply_realtime_presence_policies();`. Missing policies = a live-class roster that
silently shows nobody.

## A6. Storage — [VERIFY]

```sql
select id, public, file_size_limit, allowed_mime_types from storage.buckets where id='recordings';
select policyname from pg_policies where schemaname='storage' and tablename='objects'
 and policyname like 'recordings_objects_%';
```

`recordings` must be **`public = false`** with the four `recordings_objects_*` policies. A public
bucket exposes every class recording — launch blocker.

## A7. Function secrets — [OWNER] + [RUN]

```bash
supabase secrets set \
  AGORA_APP_ID={{AGORA_APP_ID}} \
  AGORA_APP_CERTIFICATE={{AGORA_APP_CERTIFICATE}} \
  DEEPGRAM_API_KEY={{DEEPGRAM_API_KEY}} \
  ANTHROPIC_API_KEY={{ANTHROPIC_API_KEY}} \
  REVENUECAT_WEBHOOK_AUTH={{REVENUECAT_WEBHOOK_AUTH}} \
  REVENUECAT_ENTITLEMENT=member \
  REVENUECAT_SECRET_API_KEY={{REVENUECAT_SECRET_API_KEY}}
# REVENUECAT_ALLOW_SANDBOX is deliberately NOT set in production (see the table).

supabase secrets list            # [VERIFY] names only — values are never printed
```

| Secret | Used by | Without it |
|---|---|---|
| `AGORA_APP_ID`, `AGORA_APP_CERTIFICATE` | `agora-rtc-token` | returns `mode:"mock"`, no real video |
| `DEEPGRAM_API_KEY` | `transcribe-recording` | mock transcript |
| `ANTHROPIC_API_KEY` | `transcribe-recording` (drafter) | mock notes |
| `REVENUECAT_WEBHOOK_AUTH` | `revenuecat-webhook` — compared in constant time with the request's `Authorization` header | the webhook rejects everything, so **no purchase is ever recorded** |
| `REVENUECAT_ENTITLEMENT` | `revenuecat-webhook` — the entitlement id that counts as a membership | defaults to `member`; must equal the RevenueCat entitlement id |
| `REVENUECAT_ALLOW_SANDBOX` | `revenuecat-webhook` — `'true'` honours SANDBOX events (TestFlight, Play license testers, **App Review**) | unset (production default): sandbox purchases are acknowledged with 200 but **grant no access**. Set it only on dev/preview projects, or temporarily during review (see `docs/store/app-store-connect.md` review notes) |
| `REVENUECAT_SECRET_API_KEY` | `delete-account` — server-only RevenueCat **secret** API key (v1, `sk_…`); deletes the RevenueCat customer (`app_user_id` = auth uid) after the account is deleted | the customer record stays at RevenueCat; the function logs a warning and the owner deletes it in the RevenueCat dashboard. A failed call answers 200 with `vendor_cleanup_pending: true` |
| `REVENUECAT_SECRET_API_KEY` (same secret) | `revenuecat-webhook` — on a TRANSFER event (Restore on a different DBF account under RevenueCat's default "transfer" restore behaviour) it re-reads each named account with `GET /v1/subscribers/{id}` and writes what it finds | the webhook answers 500 `server_misconfigured` to a TRANSFER, so RevenueCat retries it; the receiving account gets no access until the secret is set |
| `REVENUECAT_SECRET_API_KEY` (same secret) | `revenuecat-sync` — the paywall (Restore / Redeem / Check again) asks it to re-read the caller's own subscriber and write an active entitlement; recovers a code redeemed before sign-in, whose webhook named an anonymous RevenueCat id | answers 500 `server_misconfigured`; such a member gets no access until their first paid RENEWAL |

- Generate `REVENUECAT_WEBHOOK_AUTH` as a long random string (`openssl rand -hex 32`) and paste the
  **same value** into RevenueCat → Integrations → Webhooks → Authorization header
  (`docs/store/app-store-connect.md` §2c.7). The webhook compares the **whole** `Authorization`
  header with the secret (`revenuecat-webhook/logic.ts` `rejectInvocation`), so whatever you enter
  in RevenueCat (raw value or `Bearer <value>`) must be exactly what is stored in the secret.
- `REVENUECAT_SECRET_API_KEY` is the RevenueCat **secret** key, never an `EXPO_PUBLIC_` value and
  never the public `appl_…` / `goog_…` SDK keys.
- **Sentry is not cleaned up by code.** Events carry only the auth uid (`setSentryUser`); deleting a
  deleted member's events is a manual owner step in Sentry (search `user.id:<uid>` → delete), as is
  any RevenueCat customer left behind when `REVENUECAT_SECRET_API_KEY` is unset or the call failed.
- `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` are injected; do not set them.
- Never paste keys into a shell whose history is shared; use an env file you delete afterwards
  (`supabase secrets set --env-file prod.secrets.env`).

## A8. Deploy every Edge Function — [RUN]

```bash
ls -d supabase/functions/*/ | grep -v _shared     # must match the list below, one for one

supabase functions deploy agora-rtc-token
supabase functions deploy delete-account
supabase functions deploy live-class-reminder
supabase functions deploy notification-drain
supabase functions deploy transcribe-recording
supabase functions deploy revenuecat-webhook --no-verify-jwt
supabase functions deploy revenuecat-sync

supabase functions list                           # [VERIFY] all ACTIVE
```

**`verify_jwt` settings:**

| Function | verify_jwt | Why |
|---|---|---|
| `agora-rtc-token`, `delete-account`, `transcribe-recording`, `revenuecat-sync` | **on** (default) | called by the app with the user's JWT; the functions also check the user themselves |
| `notification-drain` | **on** (default) | called by `pg_net` (cron job `dbf-notification-drain`) with the service-role key as Bearer, which is a valid JWT |
| `live-class-reminder` | **on** (default) | NOT called under pg_cron: the `dbf-live-class-reminders` job runs the SQL `enqueue_live_class_reminders_tick()` directly. Only an external scheduler would call it, with the service-role key as Bearer |
| `revenuecat-webhook` | **off** — the one exception | RevenueCat sends its own `Authorization` secret, not a Supabase JWT; the function authenticates it itself. If `supabase/config.toml` carries `[functions.revenuecat-webhook] verify_jwt = false`, the flag is redundant but harmless |

[VERIFY] with real requests:

```bash
# 401 without a user token
curl -i -X POST "https://{{SUPABASE_PROJECT_REF}}.supabase.co/functions/v1/agora-rtc-token" \
  -H "apikey: {{PROD_ANON_KEY}}" -H "content-type: application/json" -d '{"class_id":"…"}'
# 401 with a wrong webhook secret
curl -i -X POST "https://{{SUPABASE_PROJECT_REF}}.supabase.co/functions/v1/revenuecat-webhook" \
  -H "Authorization: wrong" -H "content-type: application/json" -d '{}'
```

Then RevenueCat → Webhooks → **Send test event** → expect 200 in RevenueCat and in the function
logs. Signed in as the demo member, `agora-rtc-token` must return `"mode":"live"`.

---

## A9. Create the real people — [OWNER] + SQL

Production gets **no seed data**.

1. **Auth users:** each person signs up in the app (preferred), or Dashboard → Authentication →
   Users → Add user with "Auto Confirm User". Note each UUID.
2. **Promote staff** (SQL editor, runs as `postgres`):

```sql
update public.profiles set role = 'admin' where id = '{{ADMIN_USER_UUID}}';
update public.profiles set role = 'coach' where id in ('{{COACH_1_UUID}}');
insert into public.coach_profiles (coach_id, bio, specialties, accepting_members)
values ('{{COACH_1_UUID}}', '{{COACH_1_BIO}}', array['{{SPECIALTY_1}}'], true)
on conflict (coach_id) do update set bio = excluded.bio, specialties = excluded.specialties,
  accepting_members = excluded.accepting_members;
```

3. **Members** pick a coach in the app, or `update public.profiles set coach_id = … where id = …`.
4. **Memberships.** In-app purchases are written by `revenuecat-webhook` (`provider='revenuecat'`).
   A membership DBF arranges directly is recorded by an admin in the app (Home → **Subscriptions**,
   `app/admin/subscriptions.tsx`, which calls `admin_mark_paid`) — no SQL needed.
   `subscriptions` is never writable by the app's own users.
5. **Store-review demo accounts** (three; see the store packs):

```sql
update public.profiles set role = 'coach', full_name = 'DBF Demo Coach'
 where id = '{{DEMO_COACH_UUID}}';
update public.profiles set coach_id = '{{DEMO_COACH_UUID}}', full_name = 'DBF Demo Member'
 where id in ('{{DEMO_MEMBER_UUID}}', '{{DEMO_NEW_MEMBER_UUID}}');
-- the "active" member only; the "new" member must have NO subscriptions row so review sees the paywall
insert into public.subscriptions (member_id, status, current_period_end, provider)
values ('{{DEMO_MEMBER_UUID}}', 'active', now() + interval '365 days', 'manual')
on conflict (member_id) do update set current_period_end = excluded.current_period_end,
                                      status = 'active', updated_at = now();
```

Give the demo members a workout plan, a diet plan and a group, and schedule a daily demo class
(A10). **Set a calendar reminder to renew the demo membership.**

## A10. A daily demo live class — [OWNER]

Create it in the coach UI as the demo coach (safer than SQL; the column list in
`20260919114451_live_classes_schema.sql` is the authority if you script it — **UNVERIFIED**
template, check before running).

## A11. Scheduled work and Vault secrets — [RUN]

`20260921142000_notification_scheduling.sql` (applied by A3) creates `pg_net`/`pg_cron` and two
every-minute jobs, `dbf-live-class-reminders` and `dbf-notification-drain`. The drain is a no-op
until **both Vault secrets** exist:

```sql
select vault.create_secret(
  'https://{{SUPABASE_PROJECT_REF}}.supabase.co/functions/v1/notification-drain',
  'notification_drain_url');
select vault.create_secret('{{SUPABASE_SERVICE_ROLE_KEY}}', 'notification_service_role_key');
select public.schedule_notification_jobs();     -- idempotent

-- [VERIFY]
select jobname, schedule, active from cron.job;                    -- 2 active rows
select name from vault.secrets
 where name in ('notification_drain_url', 'notification_service_role_key');   -- 2 rows
select id, created from net._http_response order by created desc limit 5;     -- after a minute
```

The names are fixed; a typo is silently "not configured". The URL must be reachable **from the
database**, i.e. the public function URL. If `pg_cron` is unavailable the migration skips scheduling
with a NOTICE and an external scheduler must POST both functions every minute.

## A12. Post-deploy smoke test — [VERIFY]

```sql
select count(*) from public.profiles;
select member_id, status, current_period_end, provider from public.subscriptions;
select kind, count(*) from public.subscription_events group by 1;   -- 'webhook' rows after a test purchase
```

---

# B. EAS — builds and store submission

## B1. Accounts and project — [RUN]

```bash
npx eas-cli@latest login                 # as kjjungle0 (or a member of that account)
npx eas-cli@latest whoami                # [VERIFY]
npx eas-cli@latest project:info          # [VERIFY] owner kjjungle0, id acb60519-34ed-4281-aa4f-55751ce4f3b9
```

`app.json` already has `owner: kjjungle0` and `extra.eas.projectId`; do **not** run `eas init`
again. `EXPO_PUBLIC_EAS_PROJECT_ID` in every profile = that id. **[VERIFY]** `app.json` carries
`ios.bundleIdentifier: dev.DBFFitness`, `android.package: com.dbffitness.app` and
`expo.version: 2.0.0` (set by the config lane).

## B2. Environment — public values vs EAS secrets — [OWNER]

**Public `EXPO_PUBLIC_*` values** are inlined into the app bundle, so they may live in `eas.json`
→ `build.<profile>.env` (or in EAS environment variables if you prefer them out of git):

| Variable | development | preview | production | Notes |
|---|---|---|---|---|
| `EXPO_PUBLIC_APP_ENV` | `development` | `preview` | `production` | selects release behaviour |
| `EXPO_PUBLIC_SUPABASE_URL` | `http://127.0.0.1:54321` | staging URL | `https://{{SUPABASE_PROJECT_REF}}.supabase.co` | **required**; `REPLACE_` / localhost in a release build ⇒ blocking "not configured" screen (`src/config/ConfigGate.tsx`) |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | local | staging | `{{PROD_ANON_KEY}}` | **required**; never the service_role key |
| `EXPO_PUBLIC_PRIVACY_URL` / `_TERMS_URL` / `_SUPPORT_URL` | unset | site URLs | `{{PRIVACY_POLICY_URL}}` / `{{TERMS_URL}}` / `{{SUPPORT_URL}}` | **required, release-blocking** |
| `EXPO_PUBLIC_SUPPORT_EMAIL` | unset | `support@dbf-fitness.com` | `support@dbf-fitness.com` | **required, no default** |
| `EXPO_PUBLIC_AGORA_APP_ID` | unset (mock) | `{{AGORA_APP_ID}}` | `{{AGORA_APP_ID}}` | App ID only; certificate is server-side |
| `EXPO_PUBLIC_REAL_PUSH` | `false` | `true` | `true` | |
| `EXPO_PUBLIC_EAS_PROJECT_ID` | — | `acb60519-…f3b9` | `acb60519-…f3b9` | push tokens |
| `EXPO_PUBLIC_REVENUECAT_IOS_API_KEY` | unset | `appl_…` | `appl_…` | public SDK key. Unset ⇒ the paywall shows "unavailable" **only in development/preview builds**. In a production build (including a release bundle with `EXPO_PUBLIC_APP_ENV` unset) a missing key for the running platform is blocked by ConfigGate (`missing_revenuecat_key`), and a `REPLACE_…` key is blocked in any release build (`placeholder_revenuecat_key`) |
| `EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY` | unset | `goog_…` | `goog_…` | same, for the Android binary |
| `EXPO_PUBLIC_REVENUECAT_ENTITLEMENT` | `member` | `member` | `member` | must match RevenueCat and `REVENUECAT_ENTITLEMENT` |
| `EXPO_PUBLIC_SENTRY_DSN` | unset | `{{SENTRY_DSN}}` | `{{SENTRY_DSN}}` | public by design; unset ⇒ Sentry is a no-op |
| `EXPO_PUBLIC_LIVE_CLASS_EXTERNAL_URL` | optional | optional | **unset** | live-class external URL override; leave unset for store builds unless deliberately used |

The external-billing variables (`EXPO_PUBLIC_BILLING_URL`, `EXPO_PUBLIC_ALLOW_EXTERNAL_BILLING_LINK`)
are retired with RevenueCat. **[VERIFY]** neither appears in `eas.json` or the code after the
RevenueCat lane merges.

**Build-time secrets** are never `EXPO_PUBLIC_` and never in git — create them as **EAS secrets /
secret environment variables** on the `kjjungle0` project, visibility *Secret*, for the
`preview` and `production` environments:

```bash
npx eas-cli@latest env:create --name SENTRY_AUTH_TOKEN --value {{SENTRY_AUTH_TOKEN}} --visibility secret --environment production
npx eas-cli@latest env:create --name SENTRY_ORG       --value {{SENTRY_ORG}}        --visibility plaintext --environment production
npx eas-cli@latest env:create --name SENTRY_PROJECT   --value {{SENTRY_PROJECT}}    --visibility plaintext --environment production
npx eas-cli@latest env:create --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --visibility secret --environment production
npx eas-cli@latest env:list --environment production           # [VERIFY]
```

- `SENTRY_AUTH_TOKEN` / `SENTRY_ORG` / `SENTRY_PROJECT` let the `@sentry/react-native` plugin upload
  source maps and dSYMs during the build, so crash stack traces are readable. Without them the build
  still succeeds but traces are minified. Use an org auth token with release/source-map scope only.
- `GOOGLE_SERVICES_JSON` is an EAS **file** variable holding the Firebase `google-services.json` for
  `com.dbffitness.app` (FCM push on Android). The app config must point
  `android.googleServicesFile` at `process.env.GOOGLE_SERVICES_JSON` — **[VERIFY]** in the merged
  config; the file itself is never committed.
- Repeat for `preview` with staging values.

**[VERIFY] before any store build:** `grep -n 'REPLACE_' eas.json` returns nothing.

## B3. Credentials — [OWNER]

```bash
npx eas-cli@latest credentials            # interactive, once per platform
```

**iOS** — Apple ID with Admin/App Manager on the **DBFfitness LLC** team (`{{APPLE_TEAM_ID}}`):
- Distribution certificate + App Store provisioning profile for **`dev.DBFFitness`** — let EAS
  create them (the bundle id already exists; do not register a new one).
- **APNs key (.p8)** — required for push; one per team, EAS can create or reuse it. If the legacy
  app already has a key, reuse it (Apple limits keys per team).
- In-App Purchase capability is on by default for App Store profiles.

**Android:**
- **Upload keystore:** the **legacy app's upload key**, uploaded to EAS — or, if it is lost, an
  EAS-generated key registered through a Play **upload key reset** (`docs/store/google-play.md`
  §0.2). Back it up outside EAS.
- **FCM V1 service account key** (Firebase project → Project settings → Service accounts →
  generate key) uploaded under *Push Notifications: FCM V1* so Expo can deliver Android pushes.
- **Play service account JSON** for `eas submit` (Play Console → Setup → API access, "Release
  manager"), saved at `./google-play-service-account.json` — already in `.gitignore`; never commit.

## B4. Versions above the legacy apps — [RUN]

Store builds must exceed every build the legacy apps ever uploaded. With
`appVersionSource: "remote"`, EAS owns the build numbers — set them once:

```bash
npx eas-cli@latest build:version:get                      # current remote values
npx eas-cli@latest build:version:set --platform ios       # enter a buildNumber above the highest legacy iOS build
npx eas-cli@latest build:version:set --platform android   # enter a versionCode above the live Play versionCode
```

Legacy values: App Store Connect → TestFlight → Builds; Play Console → App bundle explorer.
`TODO_OWNER:` record them here: iOS `{{LEGACY_IOS_BUILD}}`, Android `{{LEGACY_VERSION_CODE}}`.
`autoIncrement: true` then bumps them on every production build.

## B5. Build and submit — [RUN]

```bash
npx eas-cli@latest build --platform all --profile production
# [VERIFY] both green; Android target SDK 36 in the AAB (google-play.md §10a)

npx eas-cli@latest submit --platform ios     --profile production   # ascAppId 6754617123
npx eas-cli@latest submit --platform android --profile production   # internal track first
```

`eas.json` → `submit.production.ios`: `ascAppId` = `6754617123`, `appleTeamId` =
`{{APPLE_TEAM_ID}}`, `appleId` = `{{APPLE_ID}}`. Android submits to **internal** (configured).

## B6. Testing tracks and release — [OWNER]

- **iOS:** TestFlight internal → real-device pass (§D) **installed over 1.1.0** → submit 2.0.0 with
  the subscription products attached, manual + phased release → switch price to Free on release
  day.
- **Android:** internal → §D over the legacy app → optional closed test → staged production
  5% → 20% → 50% → 100% → switch price to Free.

## B7. Rollback — [OWNER]

- Play: halt the rollout, ship a higher versionCode. App Store: pause phased release or remove from
  sale, ship a fix. No downgrades on either store.
- Backend: forward-only migrations; PITR if data was lost. Never `db reset` production.
- Secrets: rotate with `supabase secrets set` + redeploy; rotating `REVENUECAT_WEBHOOK_AUTH` must be
  done in RevenueCat at the same moment. The anon key only rotates with an app release.

---

# C. Monitoring — day 1

| Watch | Where | What is bad |
|---|---|---|
| Crashes and errors | **Sentry** (issues, release health for 2.0.0); Play Android vitals; App Store Connect | any crash cluster; Play's bad-behaviour thresholds 1.09% crash / 0.47% ANR (https://support.google.com/googleplay/android-developer/answer/9844486 — re-verify) |
| Purchases | RevenueCat dashboard; `revenuecat-webhook` logs; `subscription_events` `kind='webhook'` | purchases in RevenueCat with no matching webhook row = secret/URL mismatch |
| Edge Functions | Supabase → Edge Functions → Logs | 5xx on `agora-rtc-token`, `delete-account`, `revenuecat-webhook`; repeated `transcribe-recording` failures |
| Auth | Supabase → Authentication → Logs | sign-up spikes, emails not sending |
| Push | `notification-drain` logs; `notification_outbox` (`select status, count(*) from notification_outbox group by 1`) | rows piling up in `failed` or any in `dead`, or nothing enqueued at all — check `cron.job` (`dbf-notification-drain`, `dbf-live-class-reminders`) and the Vault secrets. (`live-class-reminder` only runs under an external scheduler; under pg_cron the reminders are enqueued in SQL.) |
| Agora / Deepgram / Anthropic | provider dashboards | cost spikes, 429s |
| Moderation | admin queue (`app/admin/moderation.tsx`) | anything open > 24 h breaks the Terms commitment |
| Support inbox | support@dbf-fitness.com | read daily; includes web account-deletion requests |

Sentry project settings — `TODO_OWNER:` enable "Prevent storing of IP addresses" and default data
scrubbing, set the retention the Privacy Policy §7 quotes, and alert on new issues in `production`.

---

# D. Real-device verification (must pass before public release)

One real iPhone and one real Android phone, production build, production backend.

| # | Check | iOS | Android |
|---|---|---|---|
| 1 | Install **as an update over the legacy app**, cold start; then a clean install | ☐ | ☐ |
| 2 | Sign up, 6-digit confirmation code, lands in the app; Forgot password with the emailed code | ☐ | ☐ |
| 3 | Pick a coach; assigned workout and diet plan appear | ☐ | ☐ |
| 4 | Tick exercises, finish a day, log effort — persists after restart | ☐ | ☐ |
| 5 | **Sandbox / license-tester purchase** from the paywall; `subscriptions` row written by the webhook; live classes unlock | ☐ | ☐ |
| 6 | **Restore Purchases** after reinstall and on a second device signed in to the same account | ☐ | ☐ |
| 7 | Cancel in the store sandbox; access continues to period end, then the grace/expired states show | ☐ | ☐ |
| 8 | Paywall shows price, length, auto-renew text, Terms + Privacy links | ☐ | ☐ |
| 9 | Join a live class: permission prompts, two participants see and hear each other | ☐ | ☐ |
| 10 | Push reminder arrives and opens the class (needs A11) | ☐ | ☐ |
| 11 | Coach: upload a recording → transcript → drafted notes → publish | ☐ | ☐ |
| 12 | Report and Block (roster and live class); admin sees the report in the moderation queue | ☐ | ☐ |
| 13 | Force a test error; it appears in Sentry with a readable stack trace and no email | ☐ | ☐ |
| 14 | Delete account end to end; the app warns that the store subscription is not cancelled | ☐ | ☐ |
| 15 | Android back button everywhere; notch/large-font layouts; offline errors readable | ☐ | ☐ |

---

# E. Everything the owner must supply

**Legal (deferred, do not invent):** `{{LEGAL_ENTITY}}`, `{{REGISTERED_ADDRESS}}`,
`{{GOVERNING_LAW}}`, `{{COURTS_VENUE}}`, `{{EFFECTIVE_DATE}}`, published `{{PRIVACY_POLICY_URL}}` /
`{{TERMS_URL}}` / `{{SUPPORT_URL}}`. Support email: support@dbf-fitness.com. Minimum age: 16.

**Supabase (production account):** `{{SUPABASE_PROJECT_REF}}`, `{{SUPABASE_REGION}}`,
`{{PROD_ANON_KEY}}`, the service_role key (vault only), SMTP, `{{SITE_URL}}`, backup retention,
`{{MIN_PASSWORD_LENGTH}}`, admin MFA policy.

**Vendors:** Agora App ID + certificate, Deepgram key, Anthropic key, RevenueCat project + public
SDK keys + `{{REVENUECAT_WEBHOOK_AUTH}}`, Sentry DSN + `SENTRY_AUTH_TOKEN` / org / project,
Firebase project + `google-services.json` + FCM V1 key.

**Apple:** access to the DBFfitness LLC team, `{{APPLE_ID}}`, `{{APPLE_TEAM_ID}}`, Paid Apps
agreement, product ids, legacy build number, demo credentials.

**Google:** access to the DBFfitness LLC Play Console, legacy upload key (or reset), Play API
service-account JSON, subscription product id, legacy versionCode.

**Decisions:** legacy $19.99 buyers plan (`docs/store/app-store-connect.md` §0.5,
`docs/store/google-play.md` §0.4), iPad support (iOS §0.4), admin MFA.

---

## Related documents

- `docs/legal/privacy-policy.md`, `docs/legal/terms-of-service.md`, `docs/legal/support-page.md`
  (published as `site/privacy.html`, `site/terms.html`, `site/support.html`)
- `docs/store/app-store-connect.md`, `docs/store/google-play.md`
- `docs/release-checklist.md` — the grouped human to-do list
