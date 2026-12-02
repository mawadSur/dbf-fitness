# Hermes task: finish the DBF Fitness App Store + Google Play listings

You are finishing the store setup for **DBF Fitness** (Expo SDK 57 app). Repo: `/Users/mawad/Desktop/dbf` on Mohammed's Mac.
Bundle ID and package: `com.dbffitnessllc.app`. Publisher: **DBFfitness, LLC**. Support email: **dffitness99@gmail.com**.
Every value to paste is in `/Users/mawad/Desktop/dbf/store-assets/listing.md`, and the reasoning is in `docs/store/app-store-connect.md` and `docs/store/google-play.md`.
Assets: `/Users/mawad/Desktop/dbf/store-assets/ios/` (6 × 1290×2796) and `/Users/mawad/Desktop/dbf/store-assets/android/` (6 × 1080×1920, `play-icon-512.png`, `feature-graphic-1024x500.png`).

## Hard rules
- **Do NOT click "Submit for Review" / "Add for Review" (Apple) or "Send for review" / roll out to production (Google) unless Mohammed explicitly says so in that moment.**
- Never print or paste the contents of `/Users/mawad/.eas-keys/*` (the .p8 key, Firebase admin key or Sentry token), `google-play-service-account.json`, or any password, into chat or logs.
- Do not commit or push to git without Mohammed's OK. `store-assets/` is untracked on purpose.
- Do not run the local seed (`supabase/seed.sql`) against production.

## Already done (do not redo)
App Store Connect (app ID 6839847834, team 349HW63ZWA), done via API:
- Version is 1.0.0, with build 1.0.0 (2) attached and manual release set.
- Subtitle, promo text, description, keywords, support, marketing and privacy URLs, and copyright "2026 DBFfitness, LLC" are filled in.
- Category is Health & Fitness. Content rights: no third-party content. Price: Free.
- The new age-rating questionnaire is answered, with a 16+ override.
- Six 6.9" screenshots are uploaded.

Assets and copy for Google Play are ready as files.

## Step 0: privacy policy fix (blocking for both stores)
The live policy at https://site-mawadsurs-projects.vercel.app/privacy says "No crash-reporting or performance SDK (no Sentry, no Firebase Crashlytics) is installed". The app now ships **Sentry** (`src/services/monitoring/sentry.ts`, tracesSampleRate 0.2, no setUser and no PII).
1. Edit `site/privacy.html` and `docs/legal/privacy-policy.md`. Replace that sentence with a short "Crash and performance diagnostics" section saying the following:
   - We use Sentry (Functional Software, Inc., USA) as a processor to receive crash reports and performance traces.
   - These contain the device model, OS version, app version and stack traces. They do not include your name or email.
   - They are used only to fix bugs and are kept for 90 days.
   Bump "Last updated" to today.
2. Show Mohammed the diff. Redeploy the Vercel project in `site/` only after he approves, then confirm the URL returns 200 with the new text.

## Step 1: production demo accounts (needed by both reviewers)
Follow `docs/deploy/production-people.md` §A9 "Step 5" and §A10. On the **production** Supabase project `bdkovanpnqxryjdtlcld`:
- Create a demo coach and a demo member, for example `review.coach@dbffitness.app` / `review.member@dbffitness.app`. Ask Mohammed which email domain and password to use.
- Make the member's membership active for at least 1 year.
- Give the member a workout plan, a diet plan and a group.
- Schedule a recurring daily demo live class (§A10).
- Ask Mohammed for the review contact phone number and his preferred demo-class time and timezone.
- Store the credentials in Mohammed's password manager, not in the repo.

## Step 2: finish App Store Connect (https://appstoreconnect.apple.com/apps/6839847834)
1. **App Privacy** → Get Started. Enter the table in listing.md, under "App Privacy":
   - Tracking: No.
   - Email, Name, Fitness, Audio Data, Photos or Videos, Other User Content, User ID, Product Interaction and Other Data (timezone): linked to the user, App Functionality.
   - Crash Data and Performance Data: NOT linked, App Functionality.
   Then Publish.
2. **Pricing and Availability** → Availability: ask Mohammed which countries (default suggestion: all territories). Price is already Free.
3. **App Information** → check that the age rating shows 16+ and the category is Health & Fitness.
4. **1.0.0 Prepare for Submission** → App Review Information:
   - Sign-in required: Yes. Use the demo **member** username and password.
   - Contact: Mohammed Awad, his phone, dffitness99@gmail.com.
   - Notes: paste `docs/store/app-store-connect.md` §6, with the TODO_OWNER values filled in. The privacy URL is https://site-mawadsurs-projects.vercel.app/privacy, terms is …/terms, support is …/support, and the support email is dffitness99@gmail.com. Add the demo coach credentials and the demo class time.
5. Check the screenshots (6 under iPhone 6.9"), the build (2) and the description. Save.
6. **Stop. Tell Mohammed it is ready for review and ask before pressing "Add for Review".**

## Step 3: Google Play (account "Sur Consulting", developer ID 6412248412421135947)
1. **Mohammed must finish the 3 pending account verifications** (identity/organization, contact email, phone/D-U-N-S as the console asks). Nothing below works until the console unlocks app creation.
2. Create the app: name "DBF Fitness", default language English (US), App, Free. Accept the declarations.
3. **Main store listing**: paste the short and full description from listing.md. Upload `android/play-icon-512.png`, `android/feature-graphic-1024x500.png` and the 6 phone screenshots `android/01..06-*.png`. Category: Health & Fitness. Contact email: dffitness99@gmail.com. Website: https://site-mawadsurs-projects.vercel.app/support.
4. **App content**:
   - Privacy policy URL.
   - Ads: No.
   - App access: restricted. Add 2 instructions with the demo member and coach (template in `docs/store/google-play.md` §4).
   - Content rating (IARC answers in listing.md).
   - Target audience: 16–17 and 18+ only.
   - Data safety: the table in listing.md, including Crash logs and Diagnostics (Collected, not shared) and the push token under Device or other IDs.
   - Health apps: Activity & Fitness plus Nutrition & Weight Management.
   - Financial features: No. News: No. Government: No.
5. **Internal testing release**: the first AAB for a new app must be uploaded **manually** in the console.
   - Download the production AAB (versionCode 4, EAS build 478b9ed4-6c3d-4fa5-a1d6-fb775077dbc6): https://expo.dev/artifacts/eas/E7WCtpV8JwsXuMX5VxtHPZsdvYDhFJlLuGMLAEF2fEQ.aab. It expires 2026-12-27; rebuild with `eas build -p android --profile production` if it has expired.
   - In Testing → Internal testing, create a release, upload the AAB, and let Play App Signing be enabled.
   - Add a tester list with Mohammed's Android Google account (ask him for the email). Roll out to internal testing only, then send him the opt-in link.
6. **Service account for future `eas submit`**:
   - In Google Cloud, create a service account in a project linked to Play Console and give it Release permissions in Play Console → Users and permissions.
   - Download the JSON to `/Users/mawad/Desktop/dbf/google-play-service-account.json`. It is gitignored, and `eas.json` → submit.production.android already points to it with track `internal`.
   - Alternatively, upload it to EAS credentials (`eas credentials -p android` → Google Service Account).
   - After that, `eas submit -p android --profile production` works.
7. **Stop. Do not promote to closed/production testing or send for review without Mohammed's OK.** Note that new personal or organization accounts may need a closed test with testers for 14 days before production access. Check Dashboard → "Apply for production".

## Step 4: report back
Report the following to Mohammed:
- What you completed in each store.
- The demo account emails (not the passwords).
- The Play internal-test opt-in link.
- Anything still blocked.
