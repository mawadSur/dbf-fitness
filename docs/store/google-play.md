# Google Play Console — DBF Fitness submission pack (DRAFT)

> Every field and declaration Play Console asks for, with the answers and the reasoning.
> `{{PLACEHOLDER}}` / `TODO_OWNER:` = the owner must supply it; never invent these.
> **Every policy statement cites the official page it came from — re-verify each at submission**,
> Play's forms change often.

> **Rewritten 2026-10-12** for the owner decisions: this release **replaces the legacy DBFfitness
> LLC app as an update of the existing Play listing**, and memberships are sold as **auto-renewing
> Google Play subscriptions through RevenueCat**. The earlier "new app, free, payments outside the
> app" plan is void.

- App: **DBF Fitness** — existing Play app, package **`com.dbffitness.app`** (legacy "40-day" app,
  paid at $19.99, on its own backend)
- This release: version name **2.0.0**, versionCode above the live one (§0.2)
- Developer account: DBFfitness LLC **organization** account (the one that owns the legacy app)
- Default language: **English (United States)**; English only
- App or game: **App**. Free with in-app purchases (§0.3). Contains ads: **No**.

---

## 0. Replacing the legacy app — read first

### 0.1 Same listing, same package
2.0.0 is uploaded to the **existing** app in the DBFfitness LLC Play Console under package
`com.dbffitness.app`. Do not create a new app. Existing installs receive it as an update. The build
team needs a Play Console user on that developer account with release permissions
(`TODO_OWNER:` invite them under Users and permissions).

### 0.2 Signing key and versionCode — [VERIFY] before the first upload
- **Upload key.** Play only accepts an AAB signed with the app's registered **upload key**. Open
  Play Console → the app → Test and release → **App integrity** → App signing:
  - If the owner still has the **legacy upload keystore** (whoever built 1.x has it), give it to
    EAS: `npx eas-cli@latest credentials -p android` → upload a keystore.
  - Otherwise, if the app uses **Play App Signing** (it should — required for new apps since
    2021), request an **upload key reset** on that page, generate the new key with EAS
    (`eas credentials` → generate a new keystore, then export its certificate `.pem`) and upload
    that certificate to Play. Google takes a few days to apply a reset — **start it early**.
  - If the app is not enrolled in Play App Signing and the key is lost, the package cannot be
    updated at all; stop and escalate to the owner.
- **versionCode.** Must be higher than every versionCode ever uploaded (Play Console → App bundle
  explorer shows them). `eas.json` uses `appVersionSource: "remote"`, so set the remote value once:
  `npx eas-cli@latest build:version:set --platform android` (`docs/deploy/production.md` §B4).

### 0.3 Paid → free (one way)
The legacy app is paid. Switch it to **Free** in Play Console → Monetize → App pricing when 2.0.0
goes to production. **Play does not allow a free app to become paid again** — this is permanent.

### 0.4 Existing $19.99 buyers — DECIDED 2026-10-12: one month free via Play promo codes
Legacy buyers are updated to a free app with a **$9.99/month** subscription, on a new backend where
their old account does not exist. **Owner decision (final):** they get **1 month free** through
Google Play's own **promo codes for the subscription** (iOS uses Apple Offer Codes —
`docs/store/app-store-connect.md` §0.5). No in-house redeem codes: only Google Play validates a
code; the app just opens Play's redeem page.

**Promo-code promotion — [OWNER] in Play Console** (re-verify menu names, eligibility and quarterly
limits at https://support.google.com/googleplay/android-developer/answer/6321495):

1. Monetize → **Promo codes** → **Create promotion**. Promotion type **Subscription**, product
   `dbf_member_monthly_999` (base plan `monthly`). Name it **`legacy-1-month-free`**.
2. **Free trial period: 1 month.** Promo codes for subscriptions grant a free trial, after which
   the base plan's $9.99/month price is charged unless the subscriber cancels; Play only lets
   someone without an existing subscription to the product redeem one.
3. Start / end dates (`TODO_OWNER:` match the iOS code expiry, e.g. 6 months after release), and
   the number of **one-time** codes = legacy Android buyers (plus spares) within Play's quarterly
   limit. **Download** the generated codes (CSV) when the promotion is created.
4. **Distribution by email — [OWNER].** `TODO_OWNER:` the legacy buyer email list (Play Console →
   Order management shows past orders, but the emails come from the legacy backend / Stripe list).
   Send each person one code. Say **first create your DBF Fitness 2.0 account and sign in**, then
   use the in-app path (preferred): membership screen → **Redeem a code** (type the code, or leave
   it empty and type it in Google Play); the link `https://play.google.com/redeem?code=<CODE>` only
   after signing in to the app on the same Google account. State: "one month free, then $9.99/month unless you cancel at least
   24 hours before the free month ends; cancel any time in Google Play → Payments & subscriptions."
5. Keep the CSV and the code → email record for support.

How it reaches the backend: RevenueCat sends `INITIAL_PURCHASE` with `period_type` TRIAL and price 0,
then `RENEWAL` at $9.99; `revenuecat-webhook` activates on both and records amount 0 for the free
month. When the member comes back from Play, the paywall re-reads customerInfo (now and for about
10 s) and polls the server exactly as after a purchase. A code redeemed before signing in reaches the
webhook under an anonymous RevenueCat id and is ignored; **Restore purchases** / **Check again** on
the paywall recover it through the `revenuecat-sync` Edge Function (`app-store-connect.md` §0.5).
Say it in the release notes and the support FAQ.

---

## 1. Store listing

| Field | Value | Limit |
|---|---|---|
| App name | `DBF Fitness` | 30 chars (11 used) |
| Short description | `Your coach's plan, live classes and class notes — all in one app.` | 80 chars (65 used) — https://support.google.com/googleplay/android-developer/answer/1078870 |
| Full description | see below | 4000 chars |
| App category | **Health & Fitness** | |
| Tags | Fitness, Personal training, Workout `TODO_OWNER: pick up to 5 in console` | |
| Contact email | support@dbf-fitness.com | required, shown publicly |
| Contact website | `{{SUPPORT_URL}}` | |
| Contact phone | `{{SUPPORT_PHONE}}` | optional |
| Privacy policy URL | `{{PRIVACY_POLICY_URL}}` | required |

### Full description

```
DBF Fitness is the coaching app for DBF members.

Your coach builds your plan. You follow it on your phone. Everything you and your coach need is in one place.

YOUR WORKOUT PLAN
See the day your coach planned for you, exercise by exercise, with sets, reps and notes. Tick each exercise off as you finish it, then mark the day done. Your coach follows your progress as it happens.

YOUR NUTRITION PLAN
Your diet plan, split into daily items you can check off. Simple daily accountability, not calorie maths.

LIVE CLASSES
Join your coach's live class from your phone, see your coach and your group, and train together. Live classes are for members with an active DBF membership.

CLASS NOTES
After a session your coach publishes the notes: what was covered, the cues that mattered and what to work on next.

YOUR GROUP
See who trains with your coach and who is online right now. Report or block anyone who behaves badly — our staff review every report and act within 24 hours.

EFFORT AND MILESTONES
Log effort, watch milestones land, and look back at the calendar to see the weeks you showed up.

DBF MEMBERSHIP
Live classes are included with a DBF membership, an auto-renewing subscription billed through Google Play. Cancel any time in the Play Store under Payments & subscriptions.

PERMISSIONS
Camera and microphone are used only while you are in a live class, and only if you allow them. Notifications are used only to remind you that a class is starting.

IMPORTANT
DBF Fitness is not a medical service and does not provide medical advice, diagnosis or treatment. Talk to a doctor before starting or changing any exercise or nutrition programme, and stop if you feel unwell.

An account is required.

Privacy Policy: {{PRIVACY_POLICY_URL}}
Terms of Service: {{TERMS_URL}}
Support: support@dbf-fitness.com
```

---

## 2. Graphic assets

Specs verified 2026-09-21 at
https://support.google.com/googleplay/android-developer/answer/1078870 — re-verify at submission.

| Asset | Spec | Status |
|---|---|---|
| App icon | **512 x 512 px**, 32-bit PNG **with** alpha, max 1024 KB | `TODO_OWNER:` export from the brand mark — `assets/icon.png` is the in-app icon, not the store asset |
| Feature graphic | **1024 x 500 px**, JPEG or 24-bit PNG (**no** alpha) | `TODO_OWNER:` design needed. Keep the logo out of the centre (it is cropped in some layouts) and never say "Best", "#1", "Top", "New", "Free", "Discount", "Sale" or download counts |
| Phone screenshots | JPEG or 24-bit PNG, no alpha; min dimension 320 px, max 3840 px, and no side may exceed twice the other. **At least 2 required**; Google recommends **at least 4 at 1080 px+**, portrait 9:16 (min 1080 x 1920) | plan: the same 6 screens as iOS, exported at **1080 x 1920** |
| 7" / 10" tablet screenshots | only if you claim tablet support | not needed — phone-only release |
| Alt text | supply for every asset | `TODO_OWNER:` |

Screenshot set and captions — use the same six screens and the same order as the App Store
(`docs/store/app-store-connect.md` §7): home, workout day, live class, class notes, food
check-ins, community roster. Source QA captures live in `docs/screenshots/` but are the wrong size
and were taken in the web harness; recapture on an Android emulator/device at 1080 x 1920.
**Replace every legacy asset** (icon, feature graphic, screenshots) — they show the old product.

---

## 2b. Subscriptions (Monetize) — [OWNER]

1. **Payments profile:** Play Console → Setup → Payments profile linked and verified for the
   DBFfitness LLC account (it already sells a paid app — [VERIFY] it is still active).
2. **Subscription:** Monetize → Products → Subscriptions → create product id
   **`dbf_member_monthly_999`** (suggested, same as iOS; permanent), name "DBF Membership".
3. **Base plan:** one **auto-renewing** base plan, id **`monthly`**, billing period **1 month**,
   price **$9.99 (USD)** with Play's converted local prices (`TODO_OWNER:` confirm countries),
   grace period / account hold settings (Play's grace period is separate from our 10-day
   server-side grace; both can be on). **Activate** it. No standing free-trial offer is planned:
   the legacy free month is a promo code (§0.4). If an offer is ever added, the paywall shows it
   from the store package automatically — the app hard-codes no price.
4. **RevenueCat link:** in the RevenueCat project from `docs/store/app-store-connect.md` §2c add the
   Play app (`com.dbffitness.app`) with a **Google Cloud service account** JSON that has Play
   Console access to view app information, view financial data and manage orders and
   subscriptions (RevenueCat's setup guide lists the exact permissions — re-verify). Import the
   products; RevenueCat identifies a Play product as `subscriptionId:basePlanId`
   (`dbf_member_monthly_999:monthly`). Attach it to the entitlement **`member`** and to the
   **Monthly** package (`$rc_monthly`) in the offering **`default`**.
5. **Real-time developer notifications (RTDN):** create a **Pub/Sub topic** in that Google Cloud
   project (RevenueCat can create it from its Play app settings), grant
   `google-play-developer-notifications@system.gserviceaccount.com` the **Pub/Sub Publisher** role on
   it, then Play Console → Monetize → Monetization setup → **Real-time developer notifications** →
   topic name, and *Send test notification*. RevenueCat consumes RTDN; our backend hears about
   changes only through the RevenueCat webhook (`revenuecat-webhook`, iOS pack §2c.7).
6. **License testers:** Setup → License testing → add the testers' Google accounts so internal-track
   purchases are free test purchases (renewals are accelerated).

---

## 3. App content declarations (Policy → App content)

Page: https://support.google.com/googleplay/android-developer/answer/9859455 — re-verify at
submission.

| Declaration | Answer |
|---|---|
| **Privacy policy** | `{{PRIVACY_POLICY_URL}}` |
| **Ads** | No, the app contains no ads (no ad SDK in the code) |
| **App access** | **All or some functionality is restricted** — see §4 |
| **Content ratings** | IARC questionnaire — see §5 |
| **Target audience and content** | see §6 |
| **News app** | No |
| **COVID-19 contact tracing / status** | No |
| **Data safety** | see §7 |
| **Government apps** | No |
| **Financial features** | **No** — no banking, lending, payments to others, investing or crypto. Selling the app's own subscription through Google Play Billing is not a financial feature. (The separate Data safety *financial information* answer is Yes — see §7) |
| **Health apps** | see §8 — mandatory for every app, even one with no health features |
| **Advertising ID permission** | Not declared — the app does not use `AD_ID` (no ad or analytics SDK) |

---

## 4. App access (sign-in instructions)

Play: "If your entire app or parts of your app are restricted based on login credentials, sign in
details, memberships, location, or other forms of authentication, you must provide all required
details to enable access to your app."
(https://support.google.com/googleplay/android-developer/answer/9859455)

Add these instructions in Play Console → App content → App access → "All or some functionality is
restricted":

**Instruction 1 — Member account (whole app)**
```
Name: Member account (full app)
Username: TODO_OWNER_DEMO_MEMBER_EMAIL
Password: TODO_OWNER_DEMO_MEMBER_PASSWORD
Any other instructions:
  Sign in with the credentials above. This member has an active membership, a workout plan, a diet
  plan and a group, so every screen has content.
  Live class: Community tab -> Live -> open the class -> Join. A demo class runs daily at
  TODO_OWNER_DEMO_CLASS_TIME (TODO_OWNER_TIMEZONE) for 60 minutes. Camera and microphone
  permission is requested on join; you can decline and still enter as a viewer.
  Report/block: Community tab -> open a group -> a person's row -> Report or Block.
  Account deletion: Profile tab -> Danger zone -> Delete account (type DELETE + password).
```

**Instruction 1b — Member without a membership (subscription purchase)**
```
Name: Member account (no membership - tests the subscription)
Username: TODO_OWNER_DEMO_NEW_MEMBER_EMAIL
Password: TODO_OWNER_DEMO_NEW_MEMBER_PASSWORD
Any other instructions:
  This member has no membership. Community tab -> Live -> open a class -> Join opens the
  subscription screen (Google Play Billing). Restore purchases is on the same screen. Access is
  granted by our server after Google Play confirms the purchase. For full member access without a
  purchase, use the "Member account (full app)" instructions above.
  Creating a new account: sign-up has two separate required checkboxes, the Terms / Privacy
  acceptance and "I am 16 or older".
```

**Test purchases and the production webhook.** Purchases made by Play's reviewers and license
testers are test (SANDBOX) purchases, and the production `revenuecat-webhook` ignores them (200,
no access) unless `REVENUECAT_ALLOW_SANDBOX='true'` is set (`docs/deploy/production.md` §A7). Keep
the "full app" member pre-paid (admin → Subscriptions → Mark paid, period end past the review
window), or set the flag only for the review window and unset it afterwards — while it is set, any
test purchase on production grants real access. Same choice as `docs/store/app-store-connect.md` §6.

**Instruction 2 — Coach account (live class host)**
```
Name: Coach account (starts live classes)
Username: TODO_OWNER_DEMO_COACH_EMAIL
Password: TODO_OWNER_DEMO_COACH_PASSWORD
Any other instructions:
  Use this account on a second device to start a live class and see the coach side (schedule,
  roster, class notes). Contact TODO_OWNER_SUPPORT_EMAIL and we will start a class on request
  within TODO_OWNER_REVIEW_RESPONSE during TODO_OWNER_REVIEW_HOURS.
```

---

## 5. Content rating (IARC questionnaire)

Category: **Utility, Productivity, Communication, or Other** (the app is a coaching utility with
real-time communication, not a game).

| Question area | Answer | Reasoning |
|---|---|---|
| Violence, sexuality, profanity, controlled substances, gambling, horror | **No** to all | none of this content exists; the Terms forbid it and staff moderate |
| Does the app allow users to **interact or exchange content** with each other? | **Yes** | live audio/video classes; a shared group roster |
| Can users **share their location** with other users? | **No** | no location feature at all |
| Does the app allow the purchase of digital goods? | **Yes** | the DBF membership is a Google Play subscription (§2b) |
| Does the app share user-provided personal information with third parties? | **No** (processors only) | Supabase/Agora/Deepgram/Anthropic/Expo act as our processors, not independent recipients |
| Does the app contain **user-generated content** that is shared publicly? | **No — private groups only** | content is visible only to a member's own coach and group, never publicly |
| Miscellaneous: does the app have a **moderation** system? | **Yes** | in-app report + block, staff review within 24 h |

Expected rating: **PEGI 3 / ESRB Everyone / USK 0** on content, adjusted upward by the
interaction/UGC answers (typically an "Users interact" descriptor rather than a higher age band).
Keep the store-facing minimum age consistent with the App
Store rating and the Privacy Policy: **16**, whatever IARC returns.

---

## 6. Target audience and content

- **Target age groups:** 16+ only. Tick **16–17** and **18 and over** and nothing else.
  **Do not tick any age band below 13** — that pulls the app into the Families policy and Designed
  for Families requirements, which this app cannot meet (live video with adults, UGC, no parental
  controls).
- **Could the app unintentionally appeal to children?** No — it is a private gym-member app; the
  store listing shows adults training.
- **Ads:** none.
- Keep this consistent with the Privacy Policy (§9) and the App Store age rating.

---

## 7. Data safety form

Definitions used: "**Collection**: transmitting data from your app off a user's device";
"**Sharing**: transferring user data collected from your app to a third party" — with an exception
for service providers processing on the developer's behalf
(https://support.google.com/googleplay/android-developer/answer/10787469 — re-verify at submission).

**Security practices**
- Is all of the user data collected by your app **encrypted in transit**? → **Yes** (HTTPS/TLS to
  Supabase, Agora, Deepgram, Anthropic, RevenueCat, Sentry and the push services).
- Do you provide a way for users to **request that their data be deleted**? → **Yes** — deletion is
  available **in the app** (Profile → Danger zone → Delete account) and from the web.
- **Delete account URL** (App content → Data safety, and the data-deletion questions):
  **`{{SUPPORT_URL}}#delete-account`** — the support page's *Delete your account* section
  (`site/support.html`, anchor `id="delete-account"`), which explains the in-app steps, the email
  request ("Delete my account" from the account's address), what is deleted and kept, and that a
  Play subscription is not cancelled by deleting the account. It works without the app installed,
  which is what Play requires.
- Has your app been independently validated against a global security standard? → **No**.

**Data types** — declare each as Collected = Yes, Shared = No (processors are not "sharing"),
Processed ephemerally = No unless noted, and mark whether it is required.

| Category → type | Collected | Shared | Required? | Purposes | Code evidence |
|---|---|---|---|---|---|
| Personal info → **Name** | Yes | No | Required | App functionality | `profiles.full_name` |
| Personal info → **Email address** | Yes | No | Required | App functionality, Account management | Supabase Auth |
| Personal info → **User IDs** | Yes | No | Required | App functionality | account UUID; Agora uid derived from it; RevenueCat app user id = account UUID; Sentry user id |
| Health and fitness → **Fitness info** | Yes | No | Required | App functionality | workout/exercise completions, effort, milestones, diet check-ins |
| Photos and videos → **Videos** | Yes | No | Optional | App functionality | live-class camera via Agora; coach-uploaded class recordings |
| Audio → **Voice or sound recordings** | Yes | No | Optional | App functionality | live-class microphone; coach recordings; transcripts |
| App activity → **App interactions** | Yes | No | Required | App functionality | class join/leave times, check-in timestamps |
| App activity → **Other user-generated content** | Yes | No | Required | App functionality | report reason text, coach bio/specialties, class notes |
| App activity → **Other actions** (device timezone) | Yes | No | Required | App functionality | `profiles.timezone` — the IANA zone name the device reports, synced after sign-in and on every foreground (`src/features/auth/timezoneSync.ts`, migration `20260921112000_timezone_local_dates.sql`). Used only to decide which calendar day a check-in falls on. Declared here rather than under Location: it is a region name, not a position, and no location API is called |
| Device or other IDs → **Device or other IDs** | **Yes** | No | Optional | App functionality | the **Expo/FCM push token** stored per device with its platform (`push_tokens.expo_push_token`, `platform`; `upsertPushToken` in `src/features/liveClasses/api.ts`). Google's Data safety definition covers "identifiers that relate to an individual device", and a push token does, so this is declared **Yes** rather than argued away. It is used solely to deliver class reminders, is never shared with a third party for their own purposes, and is deleted with the account. Only set when the member grants notification permission, hence Optional (https://support.google.com/googleplay/android-developer/answer/10787469 — re-verify at submission) |
| Messages → any | **No** | | | | no messaging/chat feature exists |
| Location, Contacts, Calendar, Files and docs, Web browsing | **No** | | | | no such collection in the code; no advertising ID |
| App info and performance → **Crash logs** | **Yes** | No | Required | App functionality | Sentry crash reports (`src/services/monitoring/sentry.ts`). Sentry is our service provider, so not "shared" |
| App info and performance → **Diagnostics** | **Yes** | No | Required | App functionality | Sentry error events and the performance sample (`tracesSampleRate: 0.2`), with device model, OS and app version |
| Financial info → **Purchase history** | **Yes** | No | Required | App functionality | Google Play subscription purchases via RevenueCat (product, dates, renewal status); staff-recorded payment amounts (`subscription_events.amount_cents` / `currency`, written by `app/admin/subscriptions.tsx`) |
| Financial info → User payment info (card/bank) | **No** | | | | Google Play processes the payment; the app never sees card details |

**Financial info — resolved 2026-10-12.** The staff payment screen ships
(`app/admin/subscriptions.tsx` + `MarkPaidForm.tsx`) and in-app subscriptions ship, so Purchase
history is declared. Same answer as `docs/store/app-store-connect.md` §3 and
`docs/legal/privacy-policy.md` Appendix B item 15.

**[VERIFY] SDK guidance.** Check RevenueCat's and Sentry's Play Data safety guidance at submission;
if either lists a data type not in this table (for example a device identifier), add it. Replace the
legacy app's Data safety answers entirely — they describe a different product.

Ephemeral-processing note: the **live** audio/video stream is relayed by Agora in real time and is
not stored by us — but because a coach-uploaded recording and its transcript **are** stored, the
video and audio types are declared as collected rather than ephemeral. This is the conservative and
truthful answer.

---

## 8. Health apps declaration

Mandatory for every published app — including apps with no health features — since
31 August 2024 (https://support.google.com/googleplay/android-developer/answer/14738291 —
re-verify at submission).

| Question | Answer |
|---|---|
| Does your app provide health features? | **Yes** |
| Which categories? | **Health and Fitness → Activity and Fitness**, and **Health and Fitness → Nutrition and Weight Management** |
| Any Medical category? | **No** — no diseases/conditions management, no clinical decision support, no medication management, no telehealth-style medical consultation |
| Is the app a regulated **medical device**? | **No** — no diagnosis, treatment, monitoring or measurement of a medical condition; the EEA medical-device fields do not apply |
| Health subjects research / clinical trials? | **No** |

Supporting facts: the app records completed workouts/exercises and diet-item check-ins and shows
coach-written plans and notes; it reads no sensors, no HealthKit/Health Connect data, and gives no
clinical advice. `TODO_OWNER:` Play may ask for supporting documentation or a description of the
app's health claims — point them at the description's IMPORTANT paragraph and the Terms §9.

---

## 9. Permissions justification

Declared in `app.json` → `android.permissions` (verified 2026-09-21). Play shows these to users and
may ask why each is needed.

| Permission | Why the app needs it | When it is requested |
|---|---|---|
| `android.permission.CAMERA` | send your video to your coach and group during a live class | only when joining a live class; declinable |
| `android.permission.RECORD_AUDIO` | send your voice during a live class | only when joining a live class; declinable |
| `android.permission.MODIFY_AUDIO_SETTINGS` | let the real-time video SDK route audio correctly (speaker/earpiece/headset) during a class | implicit, needed by the Agora SDK |
| `android.permission.BLUETOOTH_CONNECT` | let audio play through a connected Bluetooth headset during a class | only when a Bluetooth audio device is in use |
| `android.permission.POST_NOTIFICATIONS` | send live-class reminders | on first launch / first notification opt-in; declinable |

No sensitive-permission declaration form is required: the app requests no SMS, Call Log, location,
all-files access, `QUERY_ALL_PACKAGES` or `AD_ID`.

---

## 10. User-generated content policy compliance

Play's UGC policy requires moderation that (verbatim, re-verified 2026-09-21 at
https://support.google.com/googleplay/android-developer/answer/9876937 — re-verify at submission):
"Requires users accept the app's terms of use and/or user policy before users can create or upload
UGC"; "Defines objectionable content and behaviors … and prohibits them in the app's terms of use or
user policies"; "Conducts UGC moderation, as is reasonable and consistent with the type of UGC
hosted by the app. This includes providing an in-app system for reporting and blocking objectionable
UGC and users, and taking action against UGC or users where appropriate"; "Provides safeguards to
prevent in-app monetization from encouraging objectionable user behavior".

| Requirement | How DBF Fitness meets it |
|---|---|
| In-app reporting | Community → group → person's row → **Report** → reason (Harassment / Spam / Inappropriate content / Other) + up to 500 characters of detail (`src/components/community/ReportPanel.tsx`, `src/features/community/reportReasons.ts`, `moderation_reports` table) |
| In-app blocking | same row → **Block** → "Yes, block"; the pair disappear from each other's rosters (`user_blocks` table) |
| Moderation and action | staff review queue; action within **24 hours**; removal, suspension or account termination |
| Terms of use that users accept, with prohibited content defined | `docs/legal/terms-of-service.md` §4–7, **actively accepted in the app**: sign-up shows a required checkbox with tappable Terms and Privacy links and keeps the submit button disabled until it is ticked (`src/components/legal/TermsCheckbox.tsx`, `app/(auth)/sign-up.tsx`), and the acceptance is recorded server-side in `terms_acceptances` through the `accept_terms` RPC. Accounts that predate the terms and every future version bump are caught by `TermsGate` (`src/features/legal/TermsGate.tsx`), which blocks the app until the current `TERMS_VERSION` is accepted and offers a Sign-out escape |
| Published contact information | support@dbf-fitness.com on the support page and in the listing |
| Content is private, not public | groups are visible only to a coach's own members (row-level security) |
| Safeguards against monetization encouraging objectionable behaviour | the only thing sold is the membership subscription; there are no ads, tips, gifting, paid boosts, rewards or leaderboard prizes, so nobody can earn or pay for attention |
| In-app reporting and blocking from the live class too | the live-class participant list carries the same Report and Block actions as the community roster, reusing the same `ReportPanel` and `user_blocks` (`src/features/moderation/ParticipantModeration.tsx`) |
| Proactive filtering of objectionable material (Apple 1.2 asks for this explicitly; Play asks for moderation "as is reasonable") | A curated word-list filter (`src/features/moderation/contentFilter.ts` + `objectionableWords.ts`) on the **sign-up display name**, the **coach bio** and the **live-class title**. **Limits, stated honestly:** a word list misses obfuscation, context, other languages, images and live speech. Structural controls do the rest; human review in the admin moderation queue is the backstop. See `docs/store/app-store-connect.md` §6a |
| Moderation and action (staff side) | admin-only moderation queue `app/admin/moderation.tsx` (Home → Moderation for admins): review a report, remove a member from a group, with an append-only `moderation_actions` audit |

---

## 10a. Target API level

Play requires new apps and updates to target **Android 16 (API level 36)** from 31 August 2026
(https://support.google.com/googleplay/android-developer/answer/11926878 — re-verify). React Native
0.86 / Expo SDK 57 target API 36 by default, so no `expo-build-properties` pin is needed.
**[VERIFY] in the built AAB** before the first upload — Play Console shows the target SDK of an
uploaded bundle in App bundle explorer, or locally:

```bash
bundletool dump manifest --bundle=app.aab | grep -o 'targetSdkVersion="[0-9]*"'
```

---

## 11. Release tracks and rollout plan

The app already has a production listing, so the personal-account "12 testers for 14 days"
requirement for new apps (https://support.google.com/googleplay/android-developer/answer/14151465)
does not gate this update. Plan:

1. **Internal testing** (no review wait): upload the first 2.0.0 AAB. On real phones: install
   **over the legacy 1.x app** (update path, same signing), sign up, **test purchase with a license
   tester**, **Restore purchases** after reinstall, live class, push reminder, recording upload as a
   coach, report/block, account deletion. Confirm the RevenueCat webhook wrote the `subscriptions`
   row.
2. **Closed testing** with a handful of real members across at least two Android versions and one
   low-end phone (optional but recommended for a rebuild).
3. **Production**, staged rollout **5% → 20% → 50% → 100%**, at least 24 hours per step, watching
   Android vitals and Sentry. Switch the price to Free (§0.3) when the rollout starts.
4. Rollback: halt the rollout and ship a fixed build with a higher versionCode; users who updated
   cannot be downgraded.

---

## 12. Submission checklist

1. **owner** — Play Console access for the build team on the DBFfitness LLC account (§0.1).
2. **[VERIFY]** upload key: legacy keystore in EAS, or upload-key reset requested (§0.2).
3. **[VERIFY]** remote versionCode set above the live one (§0.2).
4. **owner** — legacy-buyer plan decided (§0.4: 1 month free via promo codes); create the
   `legacy-1-month-free` promotion and supply the legacy buyer email list.
5. **owner** — publish `{{PRIVACY_POLICY_URL}}`, `{{TERMS_URL}}`, `{{SUPPORT_URL}}` (from `site/`).
6. Subscription, base plans, RevenueCat link, RTDN, license testers (§2b).
7. Store listing (§1) and assets (§2) — replace all legacy content.
8. App content (§3–§8): privacy policy, app access with the three demo accounts, content rating
   (digital purchases = Yes), target audience 16+, **Data safety** (§7, incl. the delete-account
   URL), financial features = No, health apps.
9. **[VERIFY]** `grep -n 'REPLACE_' eas.json` returns nothing; the production profile has
   `EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY` and `EXPO_PUBLIC_APP_ENV=production`.
10. Build and upload to internal testing: `eas build -p android --profile production` →
    `eas submit -p android --profile production`; check target API 36 (§10a).
11. Real-device pass (§11 step 1), then closed testing, then staged production.
12. Keep the demo accounts alive for as long as the app is listed — Play re-reviews updates.

### Known risks

| Risk | Mitigation |
|---|---|
| Upload rejected: wrong signing key | §0.2 — sort out the upload key first; a reset takes days |
| Upload rejected: versionCode too low | `eas build:version:set` above the live value |
| Data safety mismatch | §7 includes Sentry and RevenueCat; re-check whenever a data-touching feature ships |
| Purchase not reflected in the app | RTDN not wired (RevenueCat learns late) or webhook secret mismatch — test both (§2b.5, iOS §2c.7) |
| Paid → free cannot be undone | intended; confirm with the owner before flipping (§0.3) |
| Legacy buyers | §0.4 |
