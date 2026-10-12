# Release checklist (human-owned) — DBF Fitness 2.0.0

Everything here needs accounts, keys or decisions the codebase cannot provision. Updated
2026-10-12 for the owner decisions: **replace the legacy DBFfitness LLC store apps** (iOS
`dev.DBFFitness` / app id 6754617123, live 1.1.0; Android `com.dbffitness.app`) with 2.0.0,
EAS owner `kjjungle0`, **RevenueCat in-app subscriptions**, production Supabase in a **new, separate
account**, **Sentry kept**, legal placeholders deferred.

**Every real-vendor integration below is UNVERIFIED**: none has been exercised with real keys —
not Agora, Deepgram, Anthropic, RevenueCat, App Store / Play billing, Sentry, FCM/APNs or SMTP.
Tests run against mocks and a local database only.

Step-by-step commands live in `docs/deploy/production.md`; store-console answers in
`docs/store/app-store-connect.md` and `docs/store/google-play.md`.

## Already done in code (no longer gaps)

Coach selection / onboarding, Sentry crash reporting (`src/services/monitoring/sentry.ts`, no-op
without a DSN), admin subscriptions UI (`app/admin/subscriptions.tsx`), admin moderation queue
(`app/admin/moderation.tsx`), in-app account deletion, sign-up terms acceptance + `TermsGate`,
objectionable-word filter on display name / coach bio / class title, push scheduling migration,
release-build config gate (`src/config/ConfigGate.tsx`). RevenueCat client, paywall
(`app/subscribe.tsx`) and the `revenuecat-webhook` function are in the RevenueCat lanes —
**[VERIFY] merged** before building.

## 1. Owner decisions

### Decided (2026-10-12, final)

- [x] **Price: $9.99 per month**, one auto-renewing monthly subscription (RevenueCat entitlement
      `member`, offering `default`, Monthly package `$rc_monthly`; suggested product id
      `dbf_member_monthly_999` on both stores, subscription group "DBF Membership", Play base plan
      `monthly`). No annual plan, no standing free trial. The paywall reads every price from the
      store package — nothing in the app hard-codes one
- [x] **Legacy $19.99 buyers: 1 month free** via the stores' own codes — Apple subscription Offer
      Codes (campaign `legacy-1-month-free`, one-time-use, free 1 month, new subscribers) and Google
      Play promo codes for the subscription (1-month free trial). No in-house redeem codes (Apple
      3.1.1). The paywall's **Redeem a code** opens Apple's sheet / Play's redeem page
      (`docs/store/app-store-connect.md` §0.5, `docs/store/google-play.md` §0.4). Their legacy
      accounts/data still do not carry over to the new backend
- [x] **Legal / support pages on `help.dbf-fitness.com`** (privacy, terms, support; clean URLs)
- [x] **iPad supported** — `ios.supportsTablet` and `ios.requireFullScreen` are `true` (prebuild
      checked: `TARGETED_DEVICE_FAMILY = "1,2"`, portrait-only, `UIRequiresFullScreen`). Still to do:
      capture 13-inch iPad screenshots, 2064x2752 (`app-store-connect.md` §0.4 / §7)

### Owner inputs still needed for those decisions

- [ ] **Legacy buyer email list** (from the legacy backend / Stripe — the stores do not provide
      buyers' emails), then generate, export and email the codes (iOS §0.5, Play §0.4)
- [ ] Code expiry date for both campaigns (suggest 6 months after release)

### Still open

- [ ] **Legal content** — `{{LEGAL_ENTITY}}`, `{{REGISTERED_ADDRESS}}`, `{{GOVERNING_LAW}}`,
      `{{COURTS_VENUE}}`, `{{EFFECTIVE_DATE}}`, liability cap, retention periods, rights-response
      days; then a lawyer review of `docs/legal/*` (deferred by the owner — do not fill in for them)
- [ ] **Admin MFA policy** — make TOTP mandatory for admins or keep the interim rule
      (`public.admin_mfa_required()` only enforces `aal2` once a factor is enrolled)
- [ ] Subscription territories (the $9.99 US price is decided; other territories use the stores'
      converted prices unless the owner sets them)
- [ ] Apple standard EULA vs this repo's Terms as a custom EULA
- [ ] How RevenueCat customers and Sentry events are deleted when an account is deleted
      (code: `delete-account` deletes the RevenueCat customer only if `REVENUECAT_SECRET_API_KEY`
      is set; Sentry events are always a manual owner step)

## 2. Accounts and access

- [ ] **Apple** — build team added as App Manager on the **DBFfitness LLC** team that owns
      `dev.DBFFitness`; team id; Paid Apps agreement, tax and banking active; sandbox testers
- [ ] **Google Play** — build team invited to the **legacy app's** Play Console; legacy upload
      keystore located **or** upload-key reset requested (takes days); payments profile active;
      license testers; Play API service-account JSON for `eas submit`
- [ ] **Expo/EAS** — access to `kjjungle0` (project `acb60519-34ed-4281-aa4f-55751ce4f3b9`)
- [ ] **Supabase** — the production account/organization and a Pro project in it
- [ ] **RevenueCat** — account + project with both apps, entitlement `member`, offering `default`
- [ ] **Sentry** — org + project; DSN, auth token for source maps
- [ ] **Agora** — project with App Certificate enabled
- [ ] **Deepgram** and **Anthropic** — API keys with billing
- [ ] **Firebase** — project for `com.dbffitness.app`: `google-services.json` + FCM V1 service
      account key
- [ ] **SMTP provider** for auth emails
- [ ] **Web hosting** for `site/` (privacy, terms, support with `#delete-account`) on the final
      domain

## 3. Infrastructure (production Supabase + EAS)

- [ ] `supabase logout` / `login` as the production account, `link`, `db push` — **no seed**
- [ ] Auth: confirm email on, password length ≥ 10 + leaked-password check, Site URL and `dbf://`
      redirects, custom SMTP
- [ ] Storage: `recordings` bucket private with its four policies
- [ ] Realtime presence policies present
- [ ] Function secrets: `AGORA_APP_ID`, `AGORA_APP_CERTIFICATE`, `DEEPGRAM_API_KEY`,
      `ANTHROPIC_API_KEY`, `REVENUECAT_WEBHOOK_AUTH`, `REVENUECAT_ENTITLEMENT`,
      `REVENUECAT_SECRET_API_KEY` (delete-account removes the RevenueCat customer; revenuecat-webhook
      re-reads accounts on a TRANSFER)
- [ ] Deploy **all** functions: `agora-rtc-token`, `delete-account`, `live-class-reminder`,
      `notification-drain`, `transcribe-recording`, `revenuecat-webhook` (**`--no-verify-jwt`**)
- [ ] Vault secrets `notification_drain_url` + `notification_service_role_key`, then
      `select public.schedule_notification_jobs();`
- [ ] RevenueCat webhook → `https://<prod-ref>.supabase.co/functions/v1/revenuecat-webhook` with
      the Authorization secret; "Send test event" returns 200
- [ ] App Store Server Notifications V2 → RevenueCat; Play RTDN Pub/Sub → RevenueCat
- [ ] `eas.json` production env: real Supabase URL/anon key (currently `REPLACE_*` — the URL/key are
      unknown until the project exists), Agora App ID, RevenueCat public keys, Sentry DSN, legal URLs,
      `EXPO_PUBLIC_APP_ENV=production`; `grep -n 'REPLACE_' eas.json` returns nothing
- [ ] EAS secrets: `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT`, file var
      `GOOGLE_SERVICES_JSON`
- [ ] EAS credentials: iOS distribution cert/profile for `dev.DBFFitness`, APNs key; Android legacy
      (or reset) upload key, FCM V1 key
- [ ] `eas build:version:set` above the legacy iOS build number and Play versionCode
- [ ] Demo accounts on production: member with membership, member **without** membership, coach;
      daily demo class

## 4. Store submission

- [ ] Publish `site/` and set the Privacy, Terms (EULA) and Support URLs on both existing listings
- [ ] Subscription group + auto-renewable products (ASC); subscription + base plans (Play)
- [ ] Replace **all** legacy listing content: description, screenshots, icon/feature graphic,
      What's New / release notes
- [ ] Apple App Privacy label and Play Data safety — replaced with the 2.0.0 answers (Sentry
      diagnostics, purchases, financial info, user id); Play delete-account URL =
      `{{SUPPORT_URL}}#delete-account`
- [ ] Age rating questionnaire (16+), Play target audience 16+, IARC with digital purchases = Yes
- [ ] Review notes / app-access instructions with real demo credentials
- [ ] iOS: attach the subscriptions to version 2.0.0, manual + phased release; Android: internal →
      closed (optional) → staged production
- [ ] On release: switch both apps' price from $19.99 to **Free** (Play cannot go back to paid)

## 5. Verification

- [ ] `npm run lint && npm run typecheck && CI=1 npx jest`
- [ ] **pgTAP**: `supabase test db` on a fresh local database (includes the subscription state
      machine and the new webhook / product-fix migrations)
- [ ] Real-device pass on one iPhone and one Android phone (`docs/deploy/production.md` §D),
      installed **as an update over the legacy app**, including:
  - [ ] **sandbox purchase** (iOS sandbox tester / Play license tester) → webhook row → live
        classes unlock
  - [ ] **Restore Purchases** after reinstall and on a second device
  - [ ] cancellation → access to period end → grace → expired
  - [ ] paywall disclosures (price, length, auto-renew, Terms + Privacy links) — the price line
        reads "$9.99 / month" from the store package
  - [ ] **Redeem a code**: iOS opens Apple's offer-code sheet (test with a sandbox/TestFlight offer
        code), Android opens Google Play redeem (test promo code on a license tester); after
        returning to the app the membership activates (webhook row with amount 0) and dismissing
        the sheet without redeeming does not show "activating". [VERIFY] the app does return to
        `active` AppState after the iOS sheet closes
  - [ ] **Code redeemed before sign-in**: fresh install, redeem from the email link, then sign up
        → paywall → **Restore purchases** activates (a `RESYNC` ledger row from `revenuecat-sync`)
  - [ ] live class audio/video, push reminder, recording → notes
  - [ ] report / block / admin moderation queue
  - [ ] a test error reaches Sentry with a readable stack trace and no email
  - [ ] account deletion, plus a web deletion request handled by email end to end
- [ ] Android target SDK 36 confirmed in the AAB
