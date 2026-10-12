# DBF Fitness — Privacy Policy (DRAFT)

> **STATUS: FIRST DRAFT — NOT LEGAL ADVICE.** Written by the build team from the actual
> code in this repository. Every `{{PLACEHOLDER}}` and `TODO_OWNER:` must be filled in by the
> owner, and the whole document must be reviewed by a lawyer in `{{GOVERNING_LAW}}` before it is
> published at the public Privacy Policy URL that Apple and Google require.
>
> Publish at: `{{PRIVACY_POLICY_URL}}` (must be a live, public, non-authenticated page — App Store
> Connect and Play Console both reject placeholder or 404 URLs).

**Effective date:** `{{EFFECTIVE_DATE}}`
**Last updated:** `{{EFFECTIVE_DATE}}`
**App:** DBF Fitness (iOS bundle id `dev.DBFFitness`, Android package `com.dbffitness.app`)
**Controller:** `{{LEGAL_ENTITY}}`, `{{REGISTERED_ADDRESS}}`
**Contact:** support@dbf-fitness.com

---

## 1. Who this policy covers

DBF Fitness is a private coaching app. You can only use it with an account created with an email
address and password. There are three kinds of account:

- **Members** — people coached by a DBF coach.
- **Coaches** — staff who build plans, run live classes and publish class notes.
- **Admins** — staff who manage roles, memberships and moderation.

This policy explains what `{{LEGAL_ENTITY}}` ("we") collects through the app, why, who processes it
on our behalf, how long we keep it, and how you delete it.

---

## 2. What we collect — summary

| What | Examples | Where it lives |
|---|---|---|
| Account credentials | email address, password (stored only as a hash by our auth provider) | Supabase Auth |
| Profile | full name, role (member/coach/admin), which coach you belong to, your device's timezone | `profiles` |
| Coach profile (coaches only) | bio, specialties, whether accepting members | `coach_profiles` |
| Training activity | workout plans assigned to you, completed workout days, completed exercises, effort/milestone records | `workout_plans`, `workout_days`, `workout_completions`, `exercise_completions`, `milestones` |
| Nutrition activity | diet plan assigned to you, which diet items you ticked off and on what date | `diet_plans`, `diet_plan_assignments`, `diet_items`, `diet_checkins` |
| Community | your group membership, users you block, reports you file about other users (reason text) | `groups`, `group_members`, `user_blocks`, `moderation_reports` |
| Live classes | which class you joined, when you joined and left; your live audio and video while you are in a class | `live_classes`, `live_class_participants`; audio/video streamed via Agora |
| Class recordings (coaches) | video/audio files a coach uploads, the transcript produced from them, and the class notes drafted from the transcript | `recordings` (private storage bucket), `transcripts`, `workout_notes` |
| Membership status | whether your membership is active, past due or cancelled, the date your paid period ends, and which system recorded it (in-app subscription or staff) | `subscriptions` |
| Purchases and payment records | your in-app subscription purchase history (store, product, purchase and renewal dates, the store's transaction id); amounts and currency of payments DBF staff record for you | `subscription_events`; RevenueCat |
| Push notifications | your Expo push token and the platform (ios/android) of the device it belongs to | `push_tokens` |
| Crash and error diagnostics | crash stack traces, error messages, device model, operating system and version, app version, your account's user id | Sentry |

**We do not sell your data and we do not use it for advertising or tracking.**

---

## 3. What we collect, in detail

### 3.1 Account and profile
When you sign up you give us your **full name**, an **email address** and a **password**.
Authentication is handled by Supabase Auth; we never see or store your password in readable form.
Your profile row also records your **role** (member by default) and, for members, the **coach you
are assigned to** (set by staff, not by you).

**Your timezone.** The app reads the **IANA timezone name your device reports** (for example
`Europe/Berlin`) and stores it on your profile. It is refreshed after you sign in and each time the
app returns to the foreground, so it follows you if you travel. We use it for one thing: working out
which calendar day a workout or diet check-in belongs to, so your streak does not break when you
train late at night or move between countries. It is a **timezone name, not a location** — it is not
GPS, not an address, and it is no more precise than the region your phone is set to. We do not keep
a history of previous timezones; the field holds only the current value.

### 3.2 Training and nutrition activity
When you tick an exercise, finish a workout day, log effort, or tick a diet item, we store that the
tick happened, which item it was for, and the date/time. Your coach and admins can see this — that
is the point of the product: it is how your coach follows your progress.

### 3.3 Community
The app has a group roster, the ability to **block** another user, and the ability to **report** a
user. A report stores who reported whom and the free-text **reason** you type. Reports are visible
to coaches and admins for moderation.

### 3.4 Live classes (audio and video)
Live classes run over **Agora**'s real-time audio/video service. While you are in a class, your
camera and microphone streams are sent through Agora to the other people in that class. Access is
authorised per class by our `agora-rtc-token` server function; you can only get a token for a class
run by your own coach and only while your membership gives you access.

- Camera and microphone are used **only inside a live class**, and only after iOS/Android asks you
  for permission. You can decline; you will still be able to use everything else in the app.
- **We do not record live classes automatically.** Recording is a separate action taken by a coach
  who uploads a file themselves (see 3.5).

### 3.5 Class recordings, transcripts and AI-drafted notes
A **coach** can upload a recording of a class. The file goes to a private storage bucket that only
the uploader (and our server functions) can read. Our `transcribe-recording` function then:

1. creates a short-lived signed URL for the file,
2. sends that URL to **Deepgram** (`https://api.deepgram.com/v1/listen`, model `nova-2`), which
   fetches the media and returns a text transcript,
3. sends the transcript text to **Anthropic** (`https://api.anthropic.com/v1/messages`) to draft
   structured class notes,
4. stores the transcript and the draft notes in our database for the coach to review, edit and
   publish to members.

If a class you attended is recorded by your coach, **your voice and image may be in that recording
and your words may appear in the transcript and in the notes.** Coaches must tell the class before
recording (see the Terms of Service).

### 3.6 Subscriptions, purchases and payment records
You can buy a DBF membership **inside the app** as an auto-renewing subscription. The purchase is
made with, and paid to, **Apple (App Store)** on iPhone or **Google (Google Play)** on Android,
using the payment method saved in your Apple ID or Google account. **Apple or Google processes the
payment; the app and DBF never see or store your card number, bank details or other payment
credentials.**

We use **RevenueCat** to manage those store subscriptions. When you sign in, the app tells
RevenueCat your DBF account id (a random identifier, not your email or name) so that a purchase is
attached to your account and can be restored on a new phone. RevenueCat receives the store's
**purchase receipt** (product, price tier, purchase and renewal dates, renewal status, the store's
transaction ids, and the store country/currency) and sends a notification to our server whenever
your subscription starts, renews, is cancelled or expires.

Our server then records your **membership status** in `subscriptions`: `active` / `past_due` /
`canceled`, the **end date of the paid period**, the source (`revenuecat` for an in-app
subscription, `manual` for one DBF arranged for you), and the store's original transaction id as a
reference. Each change is appended to a staff-only membership history (`subscription_events`).
Whether you have access is decided by our server from that record, not by the app.

**Payment records entered by staff.** DBF staff can also record a membership payment made to DBF
directly (for example a membership arranged at the gym). That action is logged in the same history
with the **amount and currency** DBF received, who recorded it and when. It is a bookkeeping note
typed by an administrator in the app's staff-only membership screen — never a card transaction, and
never entered by you.

We treat your purchase history and these payment amounts as **financial information** and declare
them as such on Apple's App Privacy label and Google Play's Data safety form.

### 3.7 Push notifications
If you allow notifications, the app registers an **Expo push token** and stores it with the platform
name so we can send you live-class reminders. Reminders are delivered through the **Expo push
service**, which hands them to **Apple Push Notification service (APNs)** or **Firebase Cloud
Messaging (FCM)**. You can turn notifications off in your device settings at any time.

### 3.8 Crash and error diagnostics
The app uses **Sentry** to tell us when it crashes or hits an error, so we can fix it. When that
happens the app sends Sentry a **crash report**: the stack trace and error message, the screen or
step that failed, your **device model**, **operating system and version**, the **app version**,
and an identifier for the report. When you are signed in the report can carry your **DBF account
id** so we can find and fix a problem you told us about. A small sample of app sessions also sends
**performance timings** (how long screens and network calls took).

Crash reports **do not include** your email address, your password, your workout or diet entries,
class notes, transcripts, report text, or any audio or video. We do not use Sentry for advertising
or analytics and we do not sell this data.

---

## 4. What we do NOT collect

Checked against the code in this repository on 2026-10-12:

- **No advertising or tracking SDKs.** There is no analytics, attribution or advertising library in
  the app, and no advertising identifier is read. We do not track you across other companies' apps
  or websites.
- **No crash data beyond what 3.8 describes.** Sentry is the only crash and error reporting tool
  in the app (there is no Firebase Crashlytics). Apple and Google may also give us aggregate crash
  and performance data through App Store Connect and Play Console; that is standard platform
  reporting and we do not link it to your account.
- **No location data.** The app never asks for or reads location.
- **No contacts, calendar, photo library or health-kit data.** The app does not integrate with Apple
  Health or Google Health Connect.
- **No profile photos.** The database has an unused `avatar_url` column; nothing in the app uploads
  or displays a profile picture today.
- **No card or bank data.** The app has no card form. In-app purchases are paid through Apple or
  Google, who process the payment; the app only receives a receipt (see 3.6).

---

## 5. Why we use your data (purposes)

| Purpose | Data used |
|---|---|
| Create and secure your account | email, password hash, role |
| Deliver coaching: show you your plan, let your coach follow your progress | profile, workout/diet activity, effort |
| Run live classes | class participation, live audio/video, membership status |
| Produce class notes from a coach's recording | recording file, transcript, drafted notes |
| Control access to live classes (active membership, 10-day grace period) | membership status and period end |
| Sell, renew and restore your subscription; keep membership records | account id, purchase receipts, subscription status, staff payment records |
| Send live-class reminders | push token, platform, class schedule |
| Find and fix crashes and errors | crash reports and performance timings (3.8) |
| Keep the community safe | blocks, reports, moderation decisions |
| Meet legal obligations and defend legal claims | any of the above, as required |

`TODO_OWNER:` if you serve users in the EU/UK, a lawyer should map each purpose to a GDPR legal
basis (performance of a contract for coaching delivery; legitimate interests for safety and
moderation; consent for push notifications, camera and microphone).

---

## 6. Who processes your data (processors and sub-processors)

| Processor | What they process | Why |
|---|---|---|
| **Supabase** (`{{SUPABASE_REGION}}`) | everything stored: auth, database, private file storage, server functions, realtime | our hosting and backend |
| **Agora** | live audio and video during a class; a per-class channel name and a numeric user id derived from your account id | real-time video for live classes |
| **Deepgram** | the audio/video of a coach-uploaded recording (fetched by Deepgram from a short-lived signed URL) and the transcript it returns | speech-to-text |
| **Anthropic** | the text transcript of a coach-uploaded recording | drafting class notes for the coach to review |
| **Expo** (Expo push service) | your push token and the notification text | delivering push notifications |
| **Apple (APNs) / Google (FCM)** | your push token and the notification text | final delivery to your device |
| **Apple (App Store) / Google (Google Play)** | your in-app subscription purchase and the payment for it, under your Apple ID or Google account | payment processing, billing, renewals, refunds — the app never sees your card details |
| **RevenueCat** | your DBF account id (as RevenueCat's "app user id"), store purchase receipts, subscription status and renewal history | managing in-app subscriptions and telling our server when one changes |
| **Sentry** | crash reports and error details, device model, OS and app version, your account id, performance timings (see 3.8) | crash and error diagnostics |
| `{{EMAIL_PROVIDER}}` | your email address | sending account emails (confirmation, password reset) |

Apple and Google act as independent sellers of record for in-app purchases, under their own
privacy policies, rather than as our processors.

`TODO_OWNER:` confirm this list is complete and add each provider's DPA/sub-processor page. If you
add any analytics or another SDK later, add it here **before** the build ships.

---

## 7. How long we keep it

| Data | Retention |
|---|---|
| Account, profile, training/nutrition history | for as long as your account exists |
| Live-class participation records | for as long as your account exists |
| Class recordings and transcripts | `TODO_OWNER: choose a period, e.g. 12 months, then automatic deletion` — there is no automatic deletion job in the code today |
| Moderation reports | `TODO_OWNER: choose a period, e.g. 24 months` — kept while needed for safety and to defend claims |
| Push tokens | until you delete your account, or the token stops working |
| Membership status and payment history (ours) | for as long as your account exists; `TODO_OWNER: confirm whether tax/accounting law requires keeping payment records longer, e.g. 7 years` |
| Subscription records at RevenueCat | until we delete your RevenueCat customer record — `TODO_OWNER: confirm the deletion process (see 8)` |
| Crash reports (Sentry) | `TODO_OWNER: state the retention of your Sentry plan, e.g. 90 days` |
| Backups | `TODO_OWNER: state the Supabase backup/PITR retention you buy, e.g. 7 days` |

**UNVERIFIED:** nothing in the code automatically deletes old recordings, transcripts or reports
today. Either the owner commits to a manual/scheduled deletion process, or the retention wording
above must say "until deleted by us or by you".

---

## 8. Deleting your account

You can delete your account **inside the app**: Profile → Delete account, type `DELETE` to confirm,
and re-enter your password. This calls our `delete-account` server function, which deletes the
account that owns the session — never anyone else's — and removes:

- your auth user (email, password hash, sessions),
- your profile and everything that hangs off it by cascade: workout and exercise completions, effort
  and milestones, diet check-ins, group memberships, blocks you created, reports you filed, live
  class participation, your push tokens and your membership row,
- the files you uploaded to the private recordings bucket under your own user folder.

What this does **not** remove:

- **Content other people created about you** — for example a coach's recording/transcript/notes
  that you appear in. Those belong to the other account.
- **Backups**, until they age out (see 7).
- **Records held by Apple, Google, RevenueCat and Sentry.** Apple and Google keep their own record
  of your purchase under their policies. `TODO_OWNER:` describe how DBF deletes the RevenueCat
  customer record and any Sentry events tied to the account id, and how quickly.
- `TODO_OWNER:` if you must remove a member from a coach's recording, that is a manual request to
  support@dbf-fitness.com — describe the process and the response time you commit to.

**Deleting your account does not cancel an in-app subscription.** Apple or Google bills it, so
cancel it in your Apple ID subscriptions (iPhone: Settings → your name → Subscriptions) or in Google
Play (Play Store → profile → Payments & subscriptions → Subscriptions) **before** you delete the
account, or you may be charged again.

**Without the app:** you can ask us to delete your account from the web. The steps are on our
support page, `{{SUPPORT_URL}}#delete-account`: email support@dbf-fitness.com **from the email
address on your account** with the subject "Delete my account", and we will delete it for you.

---

## 9. Children

DBF Fitness is **not intended for children**. You must be at least 16 years old to
create an account.

Minimum age set at **16** (owner decision), matching the build team's recommendation: the app
has live video with other people, user-generated reports and free-text content, and no
parental-control layer. Used consistently in this policy, in the Terms, in the App Store age
rating and in Play's "Target audience and content" declaration. We do not knowingly collect data
from anyone under that age; if we learn that we have, we delete the account.

---

## 10. Health and fitness information

The app records training and nutrition activity (workouts finished, exercises completed, diet items
ticked). That is **health and fitness information** for the purposes of Apple's App Privacy label
and Google Play's Data safety form, and we declare it as such.

**DBF Fitness is not a medical device and does not provide medical advice, diagnosis or treatment.**
Coaching content is general fitness guidance. Talk to a doctor before starting any programme, and
stop and seek help if you feel unwell. See the Terms of Service for the full disclaimer.

---

## 11. International transfers

Our backend runs in `{{SUPABASE_REGION}}`. Agora, Deepgram, Anthropic, Expo, RevenueCat, Sentry,
Apple and Google process data in the countries where they operate, which may be outside your country.
`TODO_OWNER:` if you serve the EU/UK, name the transfer mechanism (Standard Contractual Clauses /
UK IDTA) that each provider's DPA relies on.

---

## 12. Your rights

Depending on where you live you may have the right to access, correct, delete, restrict or object to
our use of your data, to data portability, and to complain to your data-protection regulator. Email
support@dbf-fitness.com. We answer within `{{RIGHTS_RESPONSE_DAYS}}` days (`TODO_OWNER:` 30 days is the
usual commitment; abuse reports are answered within 24 hours — see the Terms).

---

## 13. Security

- All traffic between the app and our backend uses HTTPS/TLS.
- Database access is protected by row-level security: members can only read their own records and
  what their coach shares with them.
- Class recordings sit in a **private** storage bucket; nobody can read a file by guessing its URL.
- Server-side keys (Agora certificate, Deepgram, Anthropic, the RevenueCat webhook secret) live only
  in server-side secrets and are never shipped inside the app.
- Subscription changes reach our server only through an authenticated webhook, and access is decided
  on the server from our own records — the app cannot grant itself a membership.
- No security is perfect; we cannot guarantee absolute security.

---

## 14. Changes to this policy

If we change this policy we will update the "Last updated" date and, for material changes, tell you
in the app or by email before the change takes effect.

---

## 15. Contact

`{{LEGAL_ENTITY}}`
`{{REGISTERED_ADDRESS}}`
support@dbf-fitness.com
Website: https://dbf-fitness.com/

---

## Appendix A — Claim → where verified in code

Every factual claim in this policy, checked against the repository. Paths are relative to the repo
root.

> **Audit basis.** The first pass of this appendix was run against commit `020fa7c`, which is the
> branch point of this document's worktree — not the tip of `main`. That produced at least one
> confidently wrong negative claim ("no timezone collection"), because
> `supabase/migrations/20260921112000_timezone_local_dates.sql` had not landed at `020fa7c`
> (`git ls-tree -r --name-only 020fa7c | grep timezone` is empty). **The whole appendix was
> re-audited against `main` on 2026-09-21** and the affected rows rewritten. Anyone re-running this
> audit must grep the tip of `main`, not this branch — and must re-run it again after the store
> branches merge, because a negative claim in a privacy policy is the expensive kind of wrong.
>
> **Re-audited 2026-10-12 against `release/v2`** for the RevenueCat / Sentry release: the old
> "no crash-reporting SDK (no Sentry)" claim had become false when `src/services/monitoring/sentry.ts`
> landed, and the "no staff payment screen" claim became false with `app/admin/subscriptions.tsx`.
> Both rows are rewritten below. The RevenueCat rows describe the agreed contract and must be
> re-checked once that code merges.

| Claim in the policy | Verified in |
|---|---|
| Email + password sign-up; name captured at sign-up | `app/(auth)/sign-up.tsx` (sends `options.data.full_name`), `src/features/auth/signUpName.ts` |
| Password never stored by us in readable form | Supabase Auth owns `auth.users`; the app only calls `supabase.auth.signUp/signInWithPassword` |
| Profile stores name, role, coach link | `supabase/migrations/20260919114447_init_extensions_and_profiles.sql` (`profiles`: `role`, `coach_id`, `full_name`, `avatar_url`) |
| Profile auto-provisioned with role `member` | `supabase/migrations/20260919152100_profile_provisioning.sql` |
| Coach bio/specialties | `supabase/migrations/20260919153000_coach_directory_and_notes_gating.sql` (`coach_profiles`) |
| Workout/exercise/effort records | `supabase/migrations/20260919114448_workout_schema.sql` (`workout_plans`, `workout_days`, `exercises`, `workout_completions`, `exercise_completions`, `milestones`) |
| Diet check-ins store member, item and date | `supabase/migrations/20260919114449_diet_schema.sql` (`diet_checkins`) |
| Blocks and reports (free-text reason) | `supabase/migrations/20260919114450_community_schema.sql` (`moderation_reports.reason`), `20260919130000_community_blocks_and_roster.sql` (`user_blocks`) |
| Live-class join/leave times | `supabase/migrations/20260919114451_live_classes_schema.sql` (`live_class_participants.joined_at/left_at`) |
| Live A/V via Agora, token gated per class | `supabase/functions/agora-rtc-token/`, `EXPO_PUBLIC_AGORA_APP_ID` in `src/types/env.d.ts` |
| Camera/mic only for live classes, with OS permission strings | `app.json` → `ios.infoPlist.NSCameraUsageDescription` / `NSMicrophoneUsageDescription`, `android.permissions` CAMERA / RECORD_AUDIO |
| Recordings land in a **private** bucket | `supabase/migrations/20260919151000_recordings_pipeline.sql` (`insert into storage.buckets … public = false`, object policies `recordings_objects_*`) |
| Deepgram transcribes from a signed URL | `supabase/functions/_shared/asr.ts` (`DEEPGRAM_URL = https://api.deepgram.com/v1/listen`, `DEEPGRAM_MODEL = nova-2`, "Deepgram fetches the media itself from the signed URL") |
| Anthropic drafts the notes from the transcript text | `supabase/functions/_shared/drafter.ts` (`ANTHROPIC_URL = https://api.anthropic.com/v1/messages`) |
| Transcript text stored | `supabase/migrations/20260919114451_live_classes_schema.sql` (`transcripts.raw_text`) |
| Membership row holds status, period end, source and a reference only | `supabase/migrations/20260919150000_subscriptions_and_live_access.sql` (`subscriptions`: `status`, `current_period_end`, `provider`, `provider_ref` — no card fields; one row per member, `member_id unique … on delete cascade`) |
| Access is decided server-side from `subscriptions` | `public.subscription_state_row()` / `get_subscription_state` in the same migration; TypeScript mirror `supabase/functions/_shared/subscriptionState.ts` (none/staff/active/grace/expired) |
| Staff membership history can hold an amount and currency | `supabase/migrations/20260921130000_admin_payments.sql` (`subscription_events.amount_cents integer`, `currency text`, `check currency ~ '^[A-Z]{3}$'`), written through `rpc('admin_mark_paid')` in `src/features/admin/api.ts` (`p_amount_cents`) |
| The staff payment screen ships | `app/admin/subscriptions.tsx` + `src/components/admin/MarkPaidForm.tsx` (amount and currency fields) call `admin_mark_paid` (verified 2026-10-12) — so financial information is declared on both store forms |
| In-app subscriptions via RevenueCat; app user id = account id | `src/services/purchases/realPurchasesService.ts` (`Purchases.logIn(userId)` / `logOut`; a purchase or restore only proceeds once `getAppUserID()` equals the account id), driven by `usePurchasesIdentity` mounted in `src/features/auth/SessionEffects.tsx`; keys `EXPO_PUBLIC_REVENUECAT_IOS_API_KEY` / `EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY` (`src/config/env.ts` `revenueCatConfig`); paywall `app/subscribe.tsx`. Verified against `release/v2` 2026-10-12 |
| RevenueCat updates our records through an authenticated webhook | Edge Function `supabase/functions/revenuecat-webhook/` (contract: `Authorization` header compared in constant time with secret `REVENUECAT_WEBHOOK_AUTH`; upserts `subscriptions` with `provider = 'revenuecat'`, `provider_ref` = original transaction id, appends `subscription_events` `kind = 'webhook'`; a TRANSFER re-reads the account from the RevenueCat REST API with the server secret `REVENUECAT_SECRET_API_KEY`). Verified against `release/v2` 2026-10-12 (`index.ts`, `logic.ts`, `transfer.ts`, migrations `20261012100000` / `20261012120000`) |
| No card data, no card form | no card input anywhere in `src/` or `app/`; purchases go through the StoreKit / Play Billing sheets via RevenueCat |
| Push token + platform stored | `supabase/migrations/20260919130100_push_tokens_and_reminders.sql` (`push_tokens.expo_push_token`, `platform`), `src/features/liveClasses/api.ts` `upsertPushToken` |
| Push delivered through Expo | `supabase/functions/notification-drain/index.ts` sends the queued `notification_outbox` rows through `supabase/functions/_shared/outbox.ts` (`EXPO_PUSH_URL = https://exp.host/--/api/v2/push/send`); the token comes from `src/services/push/realPushService.ts` (`getExpoPushTokenAsync`) |
| No analytics / ads SDK | repo-wide grep for `analytics`, `amplitude`, `firebase`, `admob` over `src/`, `app/`, `package.json` → no matches (2026-10-12) |
| Sentry crash and error reporting | `@sentry/react-native ~7.11` in `package.json`; its config plugin is added by `app.config.js` (`sentryPlugin`, only when `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` and `SENTRY_PROJECT` are set, for source-map upload); `src/services/monitoring/sentry.ts` (`initSentry`: DSN from `EXPO_PUBLIC_SENTRY_DSN`, no-op when unset, `tracesSampleRate: 0.2` = the performance sample in 3.8; `sendDefaultPii` is not enabled) |
| No location / contacts / calendar / HealthKit | no such permission in `app.json`; no matching API use in `src/` |
| Device timezone (IANA name) stored on the profile | `supabase/migrations/20260921112000_timezone_local_dates.sql` (`profiles add column if not exists timezone text not null default 'UTC'`, validated against `pg_timezone_names`); written by `src/features/auth/timezoneSync.ts` (`deviceTimezone()` = `Intl.DateTimeFormat().resolvedOptions().timeZone`, then `.update({ timezone })`) |
| Timezone refreshed after sign-in and on foreground; only the current value kept | `src/features/auth/useTimezoneSync.ts`, mounted at `src/features/auth/SessionEffects.tsx`; the column is a single `text`, overwritten in place — no history table |
| Timezone used only for the local check-in day | the 20260921112000 migration header: streaks and the one-completion-per-day rule are computed in the member's timezone |
| `avatar_url` unused | column exists in `profiles`; repo-wide grep for `avatar_url` in `src/` and `app/` → no matches |
| In-app deletion: type `DELETE` + password, deletes the session owner only | `supabase/functions/delete-account/logic.ts` ("the account being deleted is ALWAYS the owner of the verified JWT"; confirm word is case-sensitive `DELETE`), `logic.test.ts` ("returns NO user identifier, so a forged body cannot retarget the delete") |
| Deletion cascades to member data | every table above declares `references public.profiles (id) on delete cascade` |
| Deletion removes the user's own storage objects | `supabase/functions/delete-account/logic.ts` (`storagePrefix(userId)` = `<uid>/`, `collectUserObjectPaths`), `index.ts` step 4 |
| Storage cleanup can lag behind the delete | `logic.ts` `buildSuccessBody(true)` → `{ ok: true, storage_cleanup_pending: true }` |
| Row-level security limits who reads what | `20260919120000_fix_rls_infinite_recursion.sql`, `20260919140000_realtime_presence_authorization.sql`, `20260919154100_admin_read_and_hardening.sql` |
| Server secrets never in the app bundle | Deepgram/Anthropic/Agora certificate are read via `Deno.env.get(...)` inside `supabase/functions/**`; only `EXPO_PUBLIC_*` values ship in the app |

### Claims that are UNVERIFIED and must not be published as-is

| Claim | Why unverified |
|---|---|
| Retention periods for recordings, transcripts, reports and backups | no scheduled deletion exists in the code; these are owner policy decisions |
| The email provider used for confirmation / reset emails | depends on the SMTP the owner configures in Supabase Auth |
| The hosting region and backup/PITR window | depends on the Supabase Cloud project the owner creates |
| GDPR legal bases and transfer mechanisms | legal determinations, not code facts |
| "We answer rights requests within N days" | an owner commitment |
| Crash reports carry the account id and never the email | `SessionEffects` calls `setSentryUser` with the auth id only (cleared on sign-out) and `scrubEvent` strips every other user field; the Sentry project's "Prevent storing of IP addresses" / data-scrubbing settings are owner console settings |
| RevenueCat and Sentry deletion on account deletion | `delete-account` deletes the RevenueCat customer via the REST API **only when** the server secret `REVENUECAT_SECRET_API_KEY` is set (otherwise, or on failure, it is a manual owner step in the RevenueCat dashboard). It never deletes Sentry events: that is always a manual owner step in Sentry |
| What RevenueCat receives exactly | vendor behaviour, from RevenueCat's own documentation, not from this repo |

---

## Appendix B — Owner must confirm before publishing

1. `{{LEGAL_ENTITY}}` — exact registered company name.
2. `{{REGISTERED_ADDRESS}}` — registered address (Apple and Google both require reachable contact details).
3. ~~`{{SUPPORT_EMAIL}}`~~ — **resolved: support@dbf-fitness.com**, the monitored support address (same address in the Terms, the support page and both store listings).
4. `{{PRIVACY_POLICY_URL}}` — where this document will live (public, no login).
5. `{{EFFECTIVE_DATE}}`.
6. `{{GOVERNING_LAW}}` — country/state whose law governs, for the lawyer review and the Terms.
7. ~~`{{MINIMUM_AGE}}`~~ — **resolved: 16** (see §9). Matches the App Store age rating and Play's target-audience declaration.
8. `{{SUPABASE_REGION}}` — hosting region, plus backup/PITR retention.
9. `{{EMAIL_PROVIDER}}` — SMTP provider for auth emails.
10. Retention periods for recordings, transcripts and moderation reports, and who runs the deletion.
11. `{{RIGHTS_RESPONSE_DAYS}}` — the response commitment for data-rights requests.
12. ~~Crash/monitoring SDK in the first build?~~ — **resolved: yes, Sentry ships** (owner decision 2026-10-12). Sections 3.8, 4 and 6 and both store privacy forms now declare it. Remaining owner items: Sentry plan retention (§7) and the IP/data-scrubbing settings in the Sentry project.
13. Whether members outside the EU/UK only, or also inside (drives the GDPR sections).
14. The process for removing a member from a coach's recording on request.
15. ~~Does the staff "mark as paid" screen ship in v1?~~ — **resolved: it ships** (`app/admin/subscriptions.tsx`). §3.6 keeps the payment-record paragraph and both store forms declare financial information (`docs/store/app-store-connect.md` §3, `docs/store/google-play.md` §7).
16. How DBF deletes the RevenueCat customer record and Sentry events when an account is deleted (§8), and the response time.
17. Whether tax/accounting law requires keeping payment records after account deletion (§7).
