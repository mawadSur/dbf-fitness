# App Store Connect — DBF Fitness 2.0.0 submission pack (DRAFT)

> Everything App Store Connect will ask for, ready to paste, plus the answers to every
> questionnaire with the reasoning behind them. `{{PLACEHOLDER}}` / `TODO_OWNER:` = the owner must
> supply it; never invent these.
>
> **Every policy statement below cites the official Apple page it came from. Re-verify each one at
> submission** — Apple changes the guidelines and the questionnaires frequently. The age-rating
> questionnaire was replaced in 2025 and Apple's deadline for answering the updated questions
> ("by January 31, 2026, to avoid an interruption when submitting your app updates in App Store
> Connect", https://developer.apple.com/news/upcoming-requirements/?id=07242025a) has **already
> passed**, so the new questionnaire must be answered before this update is submitted.
>
> **Rewritten 2026-10-12** for the owner decisions: this release **replaces the legacy DBFfitness
> LLC app as an update of the same App Store record**, and memberships are sold as **auto-renewing
> in-app subscriptions through RevenueCat**. The earlier "new app record, free, payments outside the
> app" plan is void.

- App: **DBF Fitness** — existing App Store app **id 6754617123**, bundle id **`dev.DBFFitness`**
- Live version today: **1.1.0** (legacy "40-day" app, paid up front at $19.99, on its own backend)
- This release: marketing version **2.0.0** (`app.json` → `expo.version`), build number above every
  legacy build (§0.3)
- Publisher / seller: DBFfitness LLC (`{{LEGAL_ENTITY}}` in the legal docs), company Apple
  Developer Program team `{{APPLE_TEAM_ID}}`
- Primary language: **English (U.S.)**, English only
- Platform: **iPhone and iPad** (owner decision 2026-10-12: iPad supported). `app.json` →
  `ios.supportsTablet: true` and `ios.requireFullScreen: true` on `release/v2`; iPad screenshots
  are **required** (§7) — see §0.4

---

## 0. Replacing the legacy app — read first

### 0.1 What "update the existing record" means

- Do **not** create a new app record and do **not** register a new bundle id. 2.0.0 is uploaded to
  app id 6754617123 under bundle id `dev.DBFFitness`, so existing installs receive it as an
  ordinary update and the listing keeps its ratings and URL.
- The build must be signed by the **DBFfitness LLC team** that owns the record. EAS must be given
  access to that team (`eas credentials`, Apple ID with the **Admin** or **App Manager** role, team
  id `{{APPLE_TEAM_ID}}`). `TODO_OWNER:` confirm who holds the Account Holder / Admin role for that
  team and add the build team's Apple ID as App Manager.
- `eas.json` → `submit.production.ios`: `ascAppId` = **`6754617123`**, `appleTeamId` =
  `{{APPLE_TEAM_ID}}`, `appleId` = `{{APPLE_ID}}`.

### 0.2 Price: paid app → free with in-app subscriptions

The legacy app is a **paid** app ($19.99). 2.0.0 is free to download and sells the membership as an
auto-renewing subscription. In App Store Connect → **Pricing and Availability**, change the base
price to **Free** on the day 2.0.0 is released (not before — it would make 1.1.0 free).
`TODO_OWNER:` confirm territories (the legacy app's availability carries over).

### 0.3 Version and build numbers

- `expo.version` = **2.0.0** — must be higher than 1.1.0 or App Store Connect refuses the upload.
- Build number (`CFBundleVersion`): `eas.json` uses `appVersionSource: "remote"` with
  `autoIncrement`, so EAS owns it. Before the first build, set the remote value **above the highest
  legacy build** (App Store Connect → the app → TestFlight → Builds shows them):
  `npx eas-cli@latest build:version:set --platform ios` (see `docs/deploy/production.md` §B4).

### 0.4 [VERIFY] Device families — you cannot drop iPad in an update

Apple rejects an update that removes a device family the previous version supported. **Checked
2026-10-12:** the live 1.1.0 listing (bundle `dev.DBFFitness`, App Store id 6754617123) lists
"iPad — Requires iPadOS 15.1 or later", so 2.0.0 keeps iPad:

- `app.json` → `ios.supportsTablet: true` (UIDeviceFamily iPhone + iPad).
- `app.json` → `ios.requireFullScreen: true`, which the Expo iOS config plugin writes as
  **`UIRequiresFullScreen = YES`**. The app is portrait-only (`expo.orientation: "portrait"`), and
  an iPad app that allows multitasking (Split View / Slide Over) must declare all four iPad
  orientations or the upload fails with ITMS-90474. Full-screen opts out of multitasking, so the
  iPad build stays portrait-only. Do not remove it without first making every screen work in
  landscape and in a split window.
- Layouts: every screen's readable column is capped at a centred 640pt (`ScreenShell`,
  `FixedFooter`), backgrounds stay full-bleed, and window-derived sizes (live-class video grid,
  call controls, exercise hero, month grid) are measured against that column.
- Check: `npx expo config --type introspect | grep -i -E "tablet|fullscreen"` shows
  `supportsTablet: true`, `requireFullScreen: true` and `UIRequiresFullScreen: true`.
- iPad screenshots are **mandatory** (§7).

### 0.5 Existing $19.99 buyers — DECIDED 2026-10-12: one month free via Apple Offer Codes

People who paid $19.99 for the legacy app are updated to a free app whose membership is a
**$9.99/month** auto-renewing subscription, on a **new backend** — their legacy account and data
(api.dbf-fitness.com, Stripe) do not exist in the new system, so they create a new account.

**Owner decision (final):** every legacy buyer gets **1 month free** through Apple's own
**subscription Offer Codes** (and Google Play promo codes on Android — `google-play.md` §0.4).
After the free month the subscription renews at $9.99/month unless they cancel at least 24 hours
before it ends. **No in-house redeem codes**: an app-specific unlock mechanism is forbidden by
guideline 3.1.1, so only the store validates a code and the app just opens Apple's sheet.

**Offer Code campaign — [OWNER] in App Store Connect** (re-verify the menu names and limits at
https://developer.apple.com/help/app-store-connect/manage-subscriptions/set-up-offer-codes):

1. Monetization → Subscriptions → group **DBF Membership** → the subscription
   `dbf_member_monthly_999` → **Offer Codes** → **Create Offer Code** (the subscription must have
   been submitted / approved with 2.0.0 first, §2b.4).
2. Reference name **`legacy-1-month-free`**. Customer eligibility: **New subscribers** (legacy
   buyers never had a subscription in this group). Offer type **Free**, duration **1 month**.
   Territories: every territory the app is sold in. `TODO_OWNER:` choose the code expiry date
   (suggest 6 months after release).
3. **One-time-use codes:** Generate → number of codes = the number of legacy buyers you will email
   (plus spares), within Apple's quarterly offer-code limit (re-verify the current cap). Generation
   takes a while; when it is done, **Download** the codes as a CSV from the same page. Treat the
   file like a list of gift cards: each code works once.
4. **Distribution by email — [OWNER].** `TODO_OWNER:` the legacy buyer email list. Apple does not
   give developers buyers' emails; the only source is the legacy backend / Stripe customer list.
   Send each person **one unique code** with, in this order:
   - **first create your DBF Fitness 2.0 account and sign in** (old accounts do not carry over);
   - the in-app path (preferred): membership screen → **Redeem a code** (Apple's sheet); and
   - for those who prefer it, the link `https://apps.apple.com/redeem?ctx=offercodes&id=6754617123&code=<CODE>`,
     to be used **after** signing in to the app on the same Apple ID.
   Say plainly: "one month free, then $9.99/month unless you cancel at least 24 hours before the
   free month ends; cancel any time in Settings > your name > Subscriptions."
5. Keep the CSV and a record of which code went to which email (support needs it for "my code does
   not work"). Do not paste codes into tickets or chat.

How it reaches the backend: the redemption is an ordinary StoreKit transaction. RevenueCat sends
`INITIAL_PURCHASE` with `period_type` TRIAL / PROMOTIONAL and price 0, then `RENEWAL` at $9.99; the
`revenuecat-webhook` treats both as activating events and the ledger records amount 0 for the free
month (`supabase/functions/revenuecat-webhook/offerCodes.test.ts`). After the sheet closes the
paywall re-reads customerInfo (now and for about 10 s, while the SDK posts the transaction) and
polls the server exactly as after a purchase.

Redeemed before signing in (e.g. from the link on a fresh install): RevenueCat is still anonymous,
so the webhook names only a `$RCAnonymousID:` and is ignored, and `logIn` later only aliases it.
The member recovers it with **Restore purchases**, **Redeem a code** or **Check again** on the
paywall: each calls the `revenuecat-sync` Edge Function, which re-reads the member's own RevenueCat
subscriber with `REVENUECAT_SECRET_API_KEY` and writes the free month
(`supabase/functions/revenuecat-webhook/resync.test.ts`). Hence "sign in first" in the email.

Say it in What's New (§1) and the review notes (§6); App Review may ask how existing purchasers are
treated (guideline 3.1.2(a): an app moving to a new business model "should not take away the
primary functionality existing users have already paid for" — re-verify the wording).

---

## 1. App information

| Field | Value | Limit |
|---|---|---|
| App Name | `DBF Fitness` | 30 chars max (11 used) — https://developer.apple.com/help/app-store-connect/reference/app-information/ |
| Subtitle | `Coach, live classes, progress` | 30 chars max (29 used) |
| Primary category | **Health & Fitness** | |
| Secondary category | *(leave empty)* — `TODO_OWNER:` "Sports" is the only sensible alternative | |
| Content rights | Contains third-party content: **No** | |
| Privacy Policy URL | `{{PRIVACY_POLICY_URL}}` | required; replaces the legacy policy URL on the record |
| Support URL | `{{SUPPORT_URL}}` | required; content in `docs/legal/support-page.md` |
| Marketing URL | `https://dbf-fitness.com/` | optional |
| License Agreement | **Apple's standard EULA** (recommended) — `TODO_OWNER:` or upload `docs/legal/terms-of-service.md` as a custom EULA | App Information → License Agreement |
| Copyright | `{{YEAR}} {{LEGAL_ENTITY}}` | |
| Age rating | see §4 | |
| Pricing | **Free** with in-app purchases (switch on release day, §0.2) | |

### Promotional text (170 chars max, editable without a new build)

```
Your coach, your plan, your group — now with live classes you can join from anywhere. Tick off workouts and meals, and get the notes after every session.
```

### Description

```
DBF Fitness is the coaching app for DBF members.

Your coach builds your plan. You follow it on your phone. Everything you and your coach need lives in one place — no spreadsheets, no lost messages.

YOUR WORKOUT PLAN
See the day your coach planned for you, exercise by exercise, with sets, reps and notes. Tick each exercise off as you finish it and mark the day done. Your coach sees your progress as it happens.

YOUR NUTRITION PLAN
Your diet plan, split into daily items you can check off. Simple daily accountability, not calorie maths.

LIVE CLASSES
Join your coach's live class from your phone. See your coach and your group, train together, and pick up the notes afterwards. Live classes are included with a DBF membership.

CLASS NOTES
After a session your coach publishes the notes: what was covered, the cues that mattered, what to work on next.

YOUR GROUP
See who else trains with your coach and who is online. Report or block anyone who behaves badly — we review every report within 24 hours.

EFFORT AND MILESTONES
Log effort, watch milestones land, and look back at the calendar to see the weeks you showed up.

DBF MEMBERSHIP
The membership is an auto-renewing monthly subscription, billed to your Apple ID at the price shown in the app before you buy. It renews automatically every month unless you cancel at least 24 hours before the end of the current period; manage or cancel it any time in Settings > your name > Subscriptions. If you redeem an offer code for a free month, you are charged the monthly price when the free month ends unless you cancel at least 24 hours before.

IMPORTANT
DBF Fitness is not a medical service and does not give medical advice. Talk to a doctor before starting or changing any exercise or nutrition programme, and stop if you feel unwell.

An account is required.

Terms of Use (EULA): {{TERMS_URL}}
Privacy Policy: {{PRIVACY_POLICY_URL}}
Support: support@dbf-fitness.com
```

The Terms-of-Use and Privacy links in the description satisfy guideline 3.1.2's metadata
requirement for auto-renewable subscriptions ("a functional link to the Terms of Use (EULA)" and
privacy policy — https://developer.apple.com/app-store/review/guidelines/#3.1.2, re-verify).

### Keywords (100 characters max, comma-separated, no spaces after commas)

```
gym,coach,workout,training,live,class,plan,diet,checkin,progress,trainer,strength,group,fitness
```

### What's New in This Version (2.0.0)

```
DBF Fitness 2.0 is a brand-new app: your coach's workout and nutrition plan, live classes with your group, and class notes after every session. Create a new account to get started — accounts from the previous version do not carry over. Bought the previous version? Check your email for a code worth one month of membership free, then $9.99/month unless you cancel at least 24 hours before the free month ends. Redeem it from the membership screen (Redeem a code).
```

---

## 2. Payments — in-app subscriptions

### 2a. Why IAP

DBF's live classes are one-to-many real-time services delivered in the app, and guideline
3.1.3(d) says "One-to-few and one-to-many real-time services must use in-app purchase"; digital
subscriptions fall under 3.1.1 (https://developer.apple.com/app-store/review/guidelines/ —
re-verify). The owner chose IAP via RevenueCat, which removes the largest review risk of the earlier
plan. The external billing link (`EXPO_PUBLIC_BILLING_URL`,
`EXPO_PUBLIC_ALLOW_EXTERNAL_BILLING_LINK`) is removed with this release; **[VERIFY]**
`grep -rn 'BILLING_URL\|ALLOW_EXTERNAL_BILLING' src app eas.json` returns nothing once the
RevenueCat lane merges.

How it fits together (shared contract — the code is in the RevenueCat lane):

1. The paywall (`app/subscribe.tsx`) shows the RevenueCat **offering `default`** and buys through
   StoreKit. After sign-in the app calls `Purchases.logIn(<supabase user id>)`; on sign-out,
   `logOut`.
2. RevenueCat validates the receipt and POSTs a webhook to the Supabase Edge Function
   `revenuecat-webhook`, which writes `public.subscriptions` (`provider = 'revenuecat'`,
   `provider_ref` = original transaction id) and appends `public.subscription_events`
   (`kind = 'webhook'`).
3. Access is decided **server-side** from `subscriptions` (states none/staff/active/grace/expired).
   The app never grants access from RevenueCat's `customerInfo` alone.
4. With no RevenueCat key, a **development or preview** build's paywall degrades to a
   "subscriptions unavailable" state instead of crashing. A **production** build (including a
   release bundle with `EXPO_PUBLIC_APP_ENV` unset) without the running platform's key, or any
   release build with a `REPLACE_…` key, is blocked by ConfigGate's "This build is not
   configured" screen (`missing_revenuecat_key` / `placeholder_revenuecat_key`).

### 2b. App Store Connect setup — [OWNER]

1. **Agreements, Tax, and Banking:** the **Paid Apps** agreement must be active for the DBFfitness
   LLC team, with banking and tax forms complete. (The legacy paid app suggests it already is —
   [VERIFY].) Without it, products stay "Missing Metadata" and sandbox purchases fail.
2. **Subscription group:** Monetization → Subscriptions → create group **`DBF Membership`**
   (reference name; display name "DBF Membership").
3. **Auto-renewable subscription** in that group — **one product, monthly** (owner decision
   2026-10-12, final):
   - Product id **`dbf_member_monthly_999`** (suggested; permanent once created), reference name
     "DBF Membership Monthly", duration **1 month**.
   - Price **$9.99 (USD) per month**; let App Store Connect derive the other territories'
     equivalents (`TODO_OWNER:` confirm territories).
   - Display name "DBF Membership", description, and a **review screenshot** of the paywall.
   - **No introductory offer / free trial** is planned: the legacy free month is an Offer Code
     (§0.5), not an intro offer. If the owner ever adds one, the paywall shows it automatically
     from the store package ("1 month free, then $9.99 / month") — nothing in the app hard-codes a
     price.
4. **Submit the products with version 2.0.0.** A first subscription must be submitted together with
   a new app version (select them under the version's "In-App Purchases and Subscriptions"
   section) — re-verify at https://developer.apple.com/help/app-store-connect/manage-submissions-to-app-review/submit-an-in-app-purchase.
5. **App Store Server Notifications (V2):** App Information → App Store Server Notifications →
   Production and Sandbox URL = the URL RevenueCat shows under the iOS app's settings
   (`TODO_OWNER:` copy it from RevenueCat; do not point it at Supabase).
6. **In-App Purchase key** (Users and Access → Integrations → In-App Purchase → generate .p8) and
   the issuer id / key id — uploaded to RevenueCat so it can validate StoreKit 2 transactions. Also
   an **App Store Connect API key** if you want RevenueCat to import products and prices.
7. **Sandbox testers:** Users and Access → Sandbox → create at least one tester for §8 step 14.

### 2c. RevenueCat project — [OWNER] (shared with Android)

1. Create the project **DBF Fitness** in a RevenueCat account the owner controls
   (`TODO_OWNER:` account not created yet).
2. Add the **App Store app** (bundle id `dev.DBFFitness`, the In-App Purchase key from 2b.6) and
   the **Play Store app** (package `com.dbffitness.app`, service-account credentials — see
   `docs/store/google-play.md` §2b).
3. Products: import / add the iOS and Play products.
4. **Entitlement `member`** — attach every membership product on both stores to it. The id must
   equal `EXPO_PUBLIC_REVENUECAT_ENTITLEMENT` (default `member`) and the server secret
   `REVENUECAT_ENTITLEMENT`.
5. **Offering `default`** (mark it *current*) with one **Monthly** package (`$rc_monthly`) mapped
   to `dbf_member_monthly_999` on iOS and `dbf_member_monthly_999:monthly` on Play.
6. **Public SDK keys** (Project settings → API keys): the iOS key (`appl_…`) →
   `EXPO_PUBLIC_REVENUECAT_IOS_API_KEY`; the Android key (`goog_…`) →
   `EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY`. These are public by design; never use a **secret**
   (`sk_…`) key in the app.
7. **Webhook** (Integrations → Webhooks): URL
   `https://<prod-ref>.supabase.co/functions/v1/revenuecat-webhook`, **Authorization header** = a
   long random value that is also stored as the Supabase secret `REVENUECAT_WEBHOOK_AUTH`
   (`docs/deploy/production.md` §A7). Send to production and sandbox events (`TODO_OWNER:` or use a
   separate staging webhook for sandbox). Use RevenueCat's "Send test event" and confirm a 200 plus
   a `subscription_events` row with `kind = 'webhook'`.

### 2d. Paywall requirements Apple checks (3.1.2) — [VERIFY on the build]

- The subscription's title, length and price (per period) are shown before purchase, and the price
  is the most prominent pricing element.
- Functional links to the **Terms of Use (EULA)** and **Privacy Policy** on the paywall.
- A **Restore Purchases** control.
- Auto-renewal disclosure (renews unless cancelled at least 24 hours before the period ends;
  manage in Settings).
- Free-trial terms, if a trial is offered: the paywall reads the package's `introPrice` and shows
  "1 month free, then $9.99 / month" plus when the charge starts (only when StoreKit says the
  customer is eligible).
- **Redeem a code** (members only, iOS) opens Apple's offer-code sheet via
  `Purchases.presentCodeRedemptionSheet()`; there is no in-app code entry or validation.

---

## 3. App Privacy ("nutrition label")

Filled from the code audit in `docs/legal/privacy-policy.md` Appendix A. Definitions used:
"**Collect**: transmitting data off the device in a way that allows you and/or your third-party
partners to access it for a period longer than what is necessary to service the transmitted request
in real time"; "**Tracking**: linking data collected from your app … with Third-Party Data for
targeted advertising or advertising measurement purposes, or sharing … with a data broker"
(https://developer.apple.com/app-store/app-privacy-details/ — re-verify at submission). Data
collected by third-party SDKs (Sentry, RevenueCat) **must be included**.

The legacy app's label describes a different product; **replace it entirely** before submitting.

**Does your app collect data? → Yes.**
**Do you or your third-party partners use data for tracking? → No.** (no ads, no analytics, no
attribution SDK, no data broker)

| Data type | Collected | Linked to the user | Used to track | Purposes | Why (code) |
|---|---|---|---|---|---|
| Contact Info → **Email Address** | Yes | Yes | No | App Functionality | sign-up / sign-in (Supabase Auth) |
| Contact Info → **Name** | Yes | Yes | No | App Functionality | `profiles.full_name`, shown to coach and group |
| Health & Fitness → **Fitness** | Yes | Yes | No | App Functionality | workout/exercise completions, effort, milestones, diet check-ins |
| **Purchases → Purchase History** | Yes | Yes | No | App Functionality | in-app subscription purchases via RevenueCat (receipt, product, dates, renewal status); `subscriptions` / `subscription_events` |
| **Financial Info → Other Financial Info** | Yes | Yes | No | App Functionality | amounts and currency staff record for payments made to DBF directly (`subscription_events.amount_cents` / `currency`, written by `app/admin/subscriptions.tsx`). No card or bank data — Apple processes IAP payments |
| User Content → **Audio Data** | Yes | Yes | No | App Functionality | live-class microphone (Agora); coach-uploaded recordings and their transcripts |
| User Content → **Photos or Videos** | Yes | Yes | No | App Functionality | live-class camera (Agora); coach-uploaded class recordings |
| User Content → **Other User Content** | Yes | Yes | No | App Functionality | report reason text, coach bio/specialties, class notes |
| Identifiers → **User ID** | Yes | Yes | No | App Functionality | account UUID; Agora uid derived from it; RevenueCat app user id = account UUID; Sentry user id |
| Usage Data → **Product Interaction** | Yes | Yes | No | App Functionality | class join/leave and check-in timestamps (product records, not analytics) |
| **Diagnostics → Crash Data** | Yes | Yes | No | App Functionality | Sentry crash reports (`src/services/monitoring/sentry.ts`) |
| **Diagnostics → Performance Data** | Yes | Yes | No | App Functionality | Sentry performance sample (`tracesSampleRate: 0.2`) |
| **Diagnostics → Other Diagnostic Data** | Yes | Yes | No | App Functionality | device model, OS version, app version attached to Sentry events |
| Other Data → **Other Data Types** (device timezone) | Yes | Yes | No | App Functionality | `profiles.timezone`, the IANA zone name — a region name, not Location |

"Linked" for Diagnostics assumes Sentry events carry the account id (privacy policy §3.8). If the
build sends no user id to Sentry, Diagnostics may be declared *Not linked* — [VERIFY] against the
merged code.

**[VERIFY] SDK disclosures.** Check RevenueCat's and Sentry's own App Store privacy guidance at
submission. If RevenueCat's guidance lists **Identifiers → Device ID** (e.g. IDFV used for
attribution features), declare it; this pack does not enable any RevenueCat attribution
integration. Also include both SDKs' **privacy manifests** (`PrivacyInfo.xcprivacy`) — they ship
with the SDK packages; confirm the archive's privacy report in Xcode Organizer lists them.

**Not collected:** Location, Sensitive Info, Contacts, Browsing History, Search History,
Advertising Data, Surroundings, Body.

Decisions worth recording:

- **Health & Fitness / Fitness, not Health** — no HealthKit data, no clinical measurements.
- **Everything is "Linked to you"** — every record hangs off an account id.
- **Audio/Video are declared even though live streams are transient**, because coach-uploaded
  recordings and transcripts persist.
- **Financial Info is declared** because the staff payment screen ships (resolved 2026-10-12,
  privacy policy Appendix B item 15).

---

## 4. Age rating questionnaire

Apple replaced the old questionnaire: the ratings are now **4+, 9+, 13+, 16+, 18+**, with new
sections for In-App Controls, Capabilities, Medical or Wellness topics and Violent themes
(https://developer.apple.com/news/?id=ks775ehf). The answer deadline (31 January 2026) has passed,
so answer it in App Store Connect → App Information before submitting 2.0.0.

| Question area | Answer | Reasoning |
|---|---|---|
| **Capabilities → User-Generated Content** | **Yes** | report text, coach bio and notes, live camera/mic streams |
| **Capabilities → Social media** | **No** | no feed, posts, likes or sharing surface — only a group roster and live classes. `TODO_OWNER:` answer Yes if the in-console wording says otherwise |
| **Capabilities → Messaging and chat** | **Yes** | live classes are direct real-time audio/video between users |
| **Capabilities → Unrestricted web access** | **No** | the only links out are fixed legal/support pages; there is no in-app browser |
| **Capabilities → Advertising** | **No** | no ads |
| **In-App Controls → Parental controls / Age assurance** | **No** | none implemented |
| **Medical or Wellness → Medical or treatment information** | **No** | |
| **Medical or Wellness → Health or wellness topics** | **Yes, infrequent/mild** | general fitness and nutrition guidance, with a disclaimer |
| Mature themes, profanity, horror, alcohol/tobacco/drugs, sexuality, violence, gambling | **None** | forbidden by the Terms and moderated |
| Higher self-selected minimum | **16** | Apple: "If your app has a policy requiring a higher minimum user age than the rating assigned by Apple, you can set a higher age rating". Matches the Privacy Policy, the Terms (with sign-up attestation) and Play |

Expected outcome: UGC + real-time communication put the app at **13+**; the higher minimum takes it
to **16+**.

---

## 5. Export compliance

**DONE.** `app.json` sets `ios.infoPlist.ITSAppUsesNonExemptEncryption = false`, so App Store
Connect does not ask the encryption questions per build. The app's only cryptography is HTTPS/TLS
through the operating system's stack (Supabase, Agora, push, and the Sentry and RevenueCat SDKs,
which use the platform networking APIs). Apple: "The use of encryption that's built into the
operating system—for example, when your app makes HTTPS connections using URLSession—is typically
exempt" (https://developer.apple.com/documentation/bundleresources/information-property-list/itsappusesnonexemptencryption
— re-verify). `TODO_OWNER:` re-check if a dependency with its own crypto is added; you remain
"responsible for all liabilities associated with misinterpretation of export regulations".

---

## 6. App Review notes (paste into "Notes" in the submission)

Guideline 2.1: "include demo account info (and turn on your back-end service!) if your app includes
a login" (https://developer.apple.com/app-store/review/guidelines/ — re-verify).

```
DBF Fitness 2.0.0 is a complete rebuild of our app (same publisher, same App Store record). It is a
coaching app for DBF members; everything is behind a login, so please use the demo accounts below.

DEMO ACCOUNTS (production backend, kept live for review)
  Member, NO membership (to test the purchase)  email: TODO_OWNER_DEMO_NEW_MEMBER_EMAIL  password: TODO_OWNER_DEMO_NEW_MEMBER_PASSWORD
  Member, active membership                     email: TODO_OWNER_DEMO_MEMBER_EMAIL      password: TODO_OWNER_DEMO_MEMBER_PASSWORD
  Coach (runs live classes)                     email: TODO_OWNER_DEMO_COACH_EMAIL       password: TODO_OWNER_DEMO_COACH_PASSWORD

IN-APP PURCHASE (auto-renewable subscription "DBF Membership")
  1. Sign in as the member with NO membership.
  2. Community tab -> Live -> open a class -> Join. The subscription screen opens (it is also
     reachable from the membership card on the Profile tab). TODO_OWNER: confirm the entry points
     against the build.
  3. Pick a plan and buy with your sandbox account. Membership access is granted by our server
     after Apple's receipt is verified, usually within seconds.
  4. "Restore Purchases" is on the same screen. "Redeem a code" opens Apple's offer-code
     redemption sheet (Purchases.presentCodeRedemptionSheet); we use App Store Offer Codes to give
     buyers of the previous paid version one free month. The app has no code entry of its own.
  Terms of Use and Privacy Policy are linked on the subscription screen.
  The "active membership" account above already has access, so live classes can be reviewed
  without completing a purchase.

SIGN-UP (if you create a new account)
  Sign-up has two separate required checkboxes: accept the Terms of Use / Privacy Policy, and
  "I am 16 or older". Both must be ticked to create an account.

HOW TO SEE A LIVE CLASS
  Sign in as the member with an active membership. Community tab -> Live. A demo class is
  scheduled daily at TODO_OWNER_DEMO_CLASS_TIME (TODO_OWNER_TIMEZONE) and is joinable for 60
  minutes. iOS asks for camera and microphone permission; you can decline and still watch.
  To see the coach side, sign in as the coach on a second device. If you need a class at another
  time, email support@dbf-fitness.com and we will start one within TODO_OWNER_REVIEW_RESPONSE.

USER-GENERATED CONTENT (Guideline 1.2)
  - Filtering: display names, coach bios and live-class titles are checked against an
    objectionable-word filter before they are saved. Content is visible only inside a coach's
    private group, never publicly.
  - Report: Community tab -> open a group -> a person's row -> Report (also available on the
    participant list inside a live class).
  - Block: same row -> Block -> "Yes, block". Immediate.
  - Staff review reports in an admin moderation queue and act within 24 hours.
  - Users must accept the Terms (zero tolerance for objectionable content) at sign-up:
    TODO_OWNER_TERMS_URL
  - Contact: support@dbf-fitness.com

ACCOUNT DELETION (Guideline 5.1.1(v))
  Profile tab -> Danger zone -> Delete account -> enter password, type DELETE -> Permanently
  delete. Please test with a throwaway account. Deleting the account does not cancel an App Store
  subscription; the app says so.

FEATURES THAT NEED A REAL DEVICE
  Live class audio/video and push reminders do not work in the simulator.

HEALTH CONTENT
  General fitness and nutrition coaching, not medical advice; stated in the app, the Terms and the
  product page.

Privacy Policy: TODO_OWNER_PRIVACY_POLICY_URL
Support: TODO_OWNER_SUPPORT_URL
```

`TODO_OWNER:` create the three demo accounts **on production** (`docs/deploy/production.md` §A9).
The "no membership" account must stay without a `subscriptions` row; after review, clear any
sandbox purchase from it in RevenueCat so the next reviewer sees the paywall again.

**Sandbox purchases and the production webhook.** App Review buys with a sandbox Apple ID, and
the production `revenuecat-webhook` **ignores SANDBOX events** (200, no access granted) unless the
function secret `REVENUECAT_ALLOW_SANDBOX='true'` is set (`supabase/functions/revenuecat-webhook/
logic.ts` `isSandboxBlocked`; `docs/deploy/production.md` §A7). So a reviewer's purchase completes
in the store sheet but does **not** unlock live classes. Before submitting, pick one:

1. **Pre-paid demo member (recommended):** the "active membership" account has a manual
   `subscriptions` row (admin → Subscriptions → Mark paid, period end well past the review window)
   so every member feature can be reviewed without a purchase; the reviewer's sandbox purchase
   still exercises the paywall, the store sheet and Restore.
2. **Temporarily allow sandbox:** `supabase secrets set REVENUECAT_ALLOW_SANDBOX=true` for the
   review window, then `supabase secrets unset REVENUECAT_ALLOW_SANDBOX` once approved. While it is
   set, ANY TestFlight / sandbox purchase on production grants real access.

### 6a. Guideline 1.2 — the four precautions, checked one by one

Guideline 1.2 verbatim (https://developer.apple.com/app-store/review/guidelines/ — re-verify):
"apps with user-generated content or social networking services must include: • A method for
filtering objectionable material from being posted to the app • A mechanism to report offensive
content and timely responses to concerns • The ability to block abusive users from the service •
Published contact information so users can easily reach you". The guideline does not itself say
"zero tolerance" or require a EULA; App Review asks for both, so the Terms §4 carry them.

| Precaution | Status in DBF Fitness (verified against `release/v2`, 2026-10-12) |
|---|---|
| Filtering objectionable material | Curated word-list filter `src/features/moderation/contentFilter.ts` + `objectionableWords.ts`, wired to the **sign-up display name** (`app/(auth)/sign-up.tsx`), the **coach bio** (`src/features/coaching/validators.ts`) and the **live-class title** (`src/features/liveClasses/scheduleForm.ts`). Locale-neutral matching (NFKD fold, leet digits, repeated letters, whole words). **Honest limits:** a word list misses novel obfuscation, context, other languages, images and live speech. Structural controls do the rest: private groups, known members, staff-only report text, coach-hosted classes |
| Report + timely response | Report on every roster row and in the live class (`src/features/moderation/ParticipantModeration.tsx`); admin moderation queue `app/admin/moderation.tsx` (Home → Moderation for admins); 24-hour commitment in the Terms, support page and these notes |
| Block abusive users | Block on every roster row and in the live class (`user_blocks`) |
| Terms accepted by every user | Required sign-up checkbox (`src/components/legal/TermsCheckbox.tsx`), recorded in `terms_acceptances`; `TermsGate` re-prompts on version bumps |
| Published contact information | support@dbf-fitness.com on `{{SUPPORT_URL}}`, Terms §18, the listing, and Profile → **Legal & support** (`src/components/account/LegalSection.tsx`) |

---

## 7. Screenshots

Apple's requirement (https://developer.apple.com/help/app-store-connect/reference/screenshot-specifications/
— re-verify): 1–10 per display size, `.png`/`.jpg`, no alpha; **6.9" required** (`1320 x 2868`,
`1290 x 2796` or `1260 x 2736` portrait); 6.5" only if 6.9" is missing. **iPad is supported (§0.4),
so 13-inch iPad screenshots are REQUIRED too: `2064 x 2752` portrait** (`2048 x 2732` is also
accepted); the 11-inch and smaller iPad sizes scale down from them.

**Replace every legacy screenshot.** Plan: 6 portrait iPhone screenshots at **1290 x 2796**, and
the same 6 screens as portrait iPad screenshots at **2064 x 2752** (iPad Pro 13-inch (M4)
simulator, portrait — the app is full-screen portrait on iPad, so there is no landscape set).

| # | Screen | Caption |
|---|---|---|
| 1 | Today / home, plan assigned | "Your coach's plan, every day" |
| 2 | Workout day, a few exercises ticked | "Tick off every set as you go" |
| 3 | Live class, two video tiles | "Train live with your coach" |
| 4 | Class notes, published note | "Notes after every session" |
| 5 | Food tab, items ticked | "Your nutrition plan, ticked off" |
| 6 | Community roster, online dots | "See who trains with you" |

No pricing claims in screenshots, no "#1", real UI only, same order as Play. QA captures in
`docs/screenshots/` are the wrong size (web harness); recapture on a simulator. The subscription
**review screenshot** for each product (§2b.3) is separate and is not shown on the listing.

---

## 8. Submission checklist

**owner** = only the owner can do it.

1. **owner** — confirm build-team access to the DBFfitness LLC team (App Manager) and the team id.
2. **owner** — Agreements, Tax, and Banking: **Paid Apps** agreement active (§2b.1).
3. **owner** — publish `{{PRIVACY_POLICY_URL}}`, `{{TERMS_URL}}`, `{{SUPPORT_URL}}` (from `site/`)
   and update both URLs on the existing record.
4. **[VERIFY]** device families (§0.4) and record the answer.
5. **owner** — legacy-buyer plan is decided (§0.5: 1 month free via Offer Codes); create the
   `legacy-1-month-free` campaign after the subscription is approved and supply the legacy buyer
   email list.
6. Create the subscription group and products (§2b), the RevenueCat project, entitlement `member`,
   offering `default` and webhook (§2c); App Store Server Notifications → RevenueCat.
7. Replace the App Privacy label (§3) and answer the age rating (§4).
8. **[VERIFY]** `grep -n 'REPLACE_' eas.json` returns nothing, the production profile has the
   RevenueCat keys, and `EXPO_PUBLIC_APP_ENV=production`.
9. Set the iOS build number above the legacy builds (§0.3), then build and submit:
   `eas build --platform ios --profile production` → `eas submit --platform ios --profile production`.
10. **TestFlight** internal testing on a real iPhone: install **over 1.1.0** (update path), sign up,
    **sandbox purchase**, **Restore Purchases** on a second device / after reinstall, live class,
    push reminder, report/block, delete account. Confirm the webhook wrote the `subscriptions` row.
11. Upload screenshots (§7), description, keywords, promo text, What's New.
12. Attach the subscription products to version 2.0.0 and paste the review notes (§6).
13. Submit with **manual release** and **phased release**. On release day switch Pricing to
    **Free** (§0.2).
14. Watch Resolution Center. Most likely rejection reasons: **(a)** 3.1.2 paywall disclosures or
    missing Restore, **(b)** 1.2 UGC, **(c)** 2.1 demo account / demo class not working,
    **(d)** questions about existing paid users (§0.5).

### Known risks, with the mitigation

| Risk | Mitigation |
|---|---|
| Update removes iPad support | §0.4: done — `supportsTablet` + `requireFullScreen` are set; upload iPad screenshots (§7) |
| Legacy buyers complain or Review asks about them | §0.5: one month free via Offer Codes, said in What's New and the review notes |
| 3.1.2 paywall rejected | §2d checklist on the TestFlight build |
| Purchase succeeds but access is not granted | webhook secret mismatch or wrong URL — RevenueCat "Send test event" in §2c.7; Supabase function logs |
| Privacy label mismatch with SDKs | §3 includes Sentry and RevenueCat; re-check their guidance at submission |
| Placeholder URLs | guideline 2.1 — resolve every `{{PLACEHOLDER}}` first; `src/config/ConfigGate.tsx` blocks a release build with `REPLACE_` values |
