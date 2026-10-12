# DBF Fitness — Terms of Service and End User Licence Agreement (DRAFT)

> **STATUS: FIRST DRAFT — NOT LEGAL ADVICE.** Fill every `{{PLACEHOLDER}}` / `TODO_OWNER:` and have
> a lawyer in `{{GOVERNING_LAW}}` review it before publishing at `{{TERMS_URL}}`.
>
> **Why this document matters for the stores.** Apple App Review Guideline 1.2 requires apps with
> user-generated content to include "a method for filtering objectionable material from being posted
> to the app", "a mechanism to report offensive content and timely responses to concerns", "the
> ability to block abusive users from the service" and "published contact information so users can
> easily reach you" (https://developer.apple.com/app-store/review/guidelines/ — quoted verbatim,
> re-verified 2026-09-21, re-verify at submission). The guideline text does **not** itself use the
> words "zero tolerance" or mandate a EULA — that is App Review's standard ask when it rejects a UGC
> app under 1.2, so section 4 below carries a zero-tolerance clause anyway. Google Play's
> User Generated Content policy requires "terms of use and/or user policy" that users accept, an
> in-app reporting and blocking system, and a moderation process
> (https://support.google.com/googleplay/android-developer/answer/9876937 — re-verify at submission).
> Sections 4–7 below are written to satisfy both.

<!-- site:exclude-start -->
> **Engineering note on §10 (not part of the published text).** §10 was rewritten on 2026-10-12
> for the owner decision to sell memberships as **auto-renewing in-app subscriptions** through
> RevenueCat (Apple App Store / Google Play billing). The old "payments outside the app" wording and
> the external billing link (`EXPO_PUBLIC_BILLING_URL` / `EXPO_PUBLIC_ALLOW_EXTERNAL_BILLING_LINK`)
> go away with that change; the paywall is `app/subscribe.tsx`. Apple guideline 3.1.2 requires an
> auto-renewing subscription app to show, in the app and in its App Store metadata, a functional
> link to the Terms of Use (EULA) and the Privacy Policy, plus the subscription title, length and
> price — the paywall must carry both links. §10 deliberately names no prices: they are set in App
> Store Connect / Play Console and shown by the store sheet. `TODO_OWNER:` decide whether App Store
> Connect uses Apple's **standard EULA** (recommended; §1 below then supplements it) or uploads
> this document as a custom EULA.
<!-- site:exclude-end -->

**Effective date:** `{{EFFECTIVE_DATE}}`
**Provider:** `{{LEGAL_ENTITY}}`, `{{REGISTERED_ADDRESS}}` ("DBF", "we", "us")
**App:** DBF Fitness (iOS `dev.DBFFitness`, Android `com.dbffitness.app`)
**Contact:** support@dbf-fitness.com

---

## 1. Agreement

By creating an account or using DBF Fitness you agree to these Terms and to our Privacy Policy at
`{{PRIVACY_POLICY_URL}}`. If you do not agree, do not use the app.

These Terms are between you and `{{LEGAL_ENTITY}}` only. **Apple Inc. and Google LLC are not parties
to this agreement and are not responsible for the app or its content.** Apple and Google are
third-party beneficiaries of these Terms and may enforce them against you. To the extent these
Terms conflict with the Apple Media Services Terms of Use or the Google Play Terms of Service, the
platform terms govern for that platform.

**If you got the app from the Apple App Store,** Apple's Licensed Application End User License
Agreement (https://www.apple.com/legal/internet-services/itunes/dev/stdeula/) also applies to your
use of the app. These Terms add to it; where the two conflict, Apple's EULA governs for iOS.

## 2. Who may use DBF Fitness

- You must be at least 16 years old. **By creating an account you confirm that you are at least
  16.** If we learn that an account belongs to someone younger, we will close it. (Same number as
  the Privacy Policy §9, the App Store age rating and Play's target-audience declaration.)
- DBF Fitness is a **private app for DBF members and staff**. You need an account, and members are
  connected to a DBF coach.
- You are responsible for your account credentials and for everything done under your account. Tell
  us at support@dbf-fitness.com immediately if you think someone else has access.

## 3. Your licence

We grant you a personal, non-exclusive, non-transferable, revocable licence to use DBF Fitness on
devices you own or control, for your own non-commercial use as a DBF member or as DBF staff. You may
not copy, resell, sublicense, reverse-engineer, or use the app to build a competing service, and you
may not use automated means to scrape or bulk-download content.

---

## 4. Acceptable use and prohibited content — ZERO TOLERANCE

DBF Fitness contains user-generated content: your name and activity are visible to your coach and to
your group, you appear on camera and microphone in live classes, and you can type free text in
reports. **We have zero tolerance for objectionable content and abusive behaviour.**

You must not, in any part of the app — including live video and audio, your display name, group
chat/roster presence and report text:

- harass, bully, threaten, stalk or intimidate anyone;
- post or transmit hateful content, or attack anyone because of race, ethnicity, national origin,
  religion, disability, age, sex, gender identity or sexual orientation;
- post or transmit sexual content, nudity, or sexually suggestive behaviour; expose yourself on
  camera; or make sexual advances towards another user;
- post or transmit violent, graphic, or self-harm content, or content that encourages any of these;
- impersonate another person, a coach, or DBF;
- share content you do not have the right to share, or infringe anyone's intellectual property;
- record, screenshot, re-stream or redistribute a live class or another member's image, voice or
  personal information without their consent and DBF's permission;
- share medical claims, sell products or services, or promote another business;
- upload malware, attempt to break the app's security, probe our systems, or access another member's
  data;
- use the app for anything illegal.

Coaches additionally must not upload a recording of a class without having told the participants
that the class is being recorded (see 8).

## 5. Reporting, blocking and how we respond

- **Report** — every member list entry has a **Report** action. Tell us who and why; the report goes
  straight to DBF staff.
- **Block** — every member list entry has a **Block** action. A blocked user disappears from your
  roster and you disappear from theirs. Blocking is yours to control and does not need our approval.
- **Email** — you can always email support@dbf-fitness.com.

**Our commitment: we review every report and act on objectionable content and abusive users within
24 hours of the report being filed.** Acting may mean removing content, warning the user, removing
them from a group or live class, suspending them, or terminating their account and ejecting them
from the service. We may act without notice where someone is at risk.

If you are in danger, contact your local emergency services first.

## 6. Moderation and removal

We may review, remove or restrict any content or account that breaks these Terms, and we may keep a
record of a report and the action taken for safety and legal reasons even after an account is
deleted. We are not obliged to pre-screen content, and we make no promise that everything you see
has been reviewed.

## 7. Suspension and termination

We may suspend or terminate your access immediately if you break these Terms, if your membership
ends, or if we must do so by law. Terminating your account does not cancel an in-app subscription
billed by Apple or Google; `TODO_OWNER:` state whether DBF will request a refund from the store or
otherwise compensate a member whose account is terminated for a reason other than a breach. You may stop using the app at any time and delete your account in
the app (see 11). Sections 6, 9, 12, 13, 14, 15 and 16 survive termination.

---

## 8. Live classes — conduct and consent

- Live classes are audio/video sessions with your coach and other members. **Assume other people can
  see and hear you** whenever your camera or microphone is on. You can leave a class at any time,
  and you can deny camera/microphone permission and still use the rest of the app.
- Be dressed appropriately and in an appropriate setting. Anything in 4 applies on camera.
- **Recording:** DBF does not record classes automatically. A coach may upload a recording of a class
  so that class notes can be produced from it. A coach must tell participants **before** recording.
  If you do not want to be recorded, tell your coach before the class; you may be asked to keep your
  camera and microphone off for that class.
- Recordings are transcribed by an automated speech-to-text service and turned into draft notes by an
  AI service; a coach reviews and edits the notes before they are published. See the Privacy Policy
  section 3.5.
- **You may not record, screenshot or re-stream a class.**

## 9. Health and fitness disclaimer — read this

**DBF Fitness is not a medical service. Nothing in the app is medical advice, diagnosis or
treatment, and no coach is acting as your doctor.**

- Consult a qualified healthcare professional before starting or changing any exercise or nutrition
  programme, especially if you are pregnant, have an injury, a heart condition, or any other medical
  condition.
- Exercise carries a risk of injury. You take part at your own risk, you are responsible for judging
  what is safe for you, and you must stop immediately and seek medical help if you feel unwell.
- Nutrition guidance in the app is general and is not a prescribed diet.
- In an emergency, call your local emergency number. The app is not for emergencies.

## 10. Subscriptions and payments

- **What you buy.** A DBF membership is sold in the app as an **auto-renewing monthly
  subscription**, **billed every month** (US$9.99 per month in the United States; the store shows
  the equivalent local price in other countries). It unlocks the membership features shown on the
  subscription screen, including live classes. Coaches and admins do not need one. The price and
  billing period are shown on that screen and in the Apple or Google payment sheet before you
  confirm.
- **Who bills you.** Payment is taken by **Apple** (App Store) or **Google** (Google Play) and
  charged to the payment method on your Apple ID or Google account when you confirm the purchase.
  DBF never sees or stores your card details. Taxes are applied by the store where required.
- **Automatic renewal.** Your subscription **renews automatically** at the end of each billing
  period, for the same length and at the then-current price, **unless you cancel it at least 24
  hours before the end of the current period**. Your account is charged for the renewal within the
  24 hours before the period ends.
- **Managing and cancelling.** You can manage or cancel the subscription at any time in your store
  account settings — on iPhone: **Settings → your name → Subscriptions**; on Android: **Play Store →
  profile → Payments & subscriptions → Subscriptions**. Cancelling stops the next renewal; you keep
  access until the end of the period you have already paid for. **Deleting your DBF account or the
  app does not cancel the subscription** — cancel it in the store.
- **Free months, offer codes and trials.** We may give a free month through the store's own codes
  (an **Apple Offer Code** or a **Google Play promo code** — for example to people who bought the
  previous paid version of the app), or offer a free trial or introductory price; its length and
  the price that follows are shown before you confirm. A free month or trial **converts to a paid
  subscription automatically**: **after the free month you are charged US$9.99 per month (or the
  local price shown) unless you cancel at least 24 hours before the free month ends**, and the
  subscription then renews monthly as described above. Codes are redeemed in the App Store or
  Google Play, are subject to the store's terms, are for one person, have no cash value and may
  expire. Any unused part of a free trial ends when you buy a subscription.
- **Refunds.** Purchases are made with Apple or Google, so **refunds are handled by them under their
  own refund policies** (Apple: https://reportaproblem.apple.com; Google Play:
  https://support.google.com/googleplay/answer/2479637). DBF cannot issue a refund for a store
  purchase itself. Statutory rights you have under consumer law are not affected.
- **Price changes.** If we change the price of a subscription, the store tells you in advance, as
  its rules require, and where the store requires your consent to a price increase the subscription
  will not renew at the new price unless you agree. You can cancel before the new price applies.
- **Restoring purchases.** On a new or reset phone, sign in to the same DBF account and use
  **Restore purchases** on the subscription screen.
- **Late or failed payments.** If a renewal payment fails, the store may retry it. While a payment is
  late you keep access to live classes for a **10-day grace period** and the app reminds you; after
  that, live classes are locked until the subscription is active again. Everything else in the app
  keeps working.
- **Memberships arranged with DBF directly.** If DBF has arranged your membership outside the app
  (for example at the gym), DBF records it on your account and it is governed by your separate
  agreement with `{{LEGAL_ENTITY}}` — `TODO_OWNER: link or attach that agreement/refund policy`.

## 11. Your account and deletion

You may delete your account at any time: **Profile → Delete account**, type `DELETE`, confirm with
your password. This permanently deletes your account and your personal records — see Privacy Policy
section 8 for exactly what is and is not removed. Deletion is immediate and cannot be undone.
Deleting your app account **does not cancel an in-app subscription** — cancel it in your Apple ID or
Google Play settings (see 10) first, or you may be charged again. It also does not cancel a
membership arranged with DBF directly; contact DBF for that. If you cannot use the app, you can ask
for deletion by email — see the support page.

## 12. Our content and yours

- DBF and its licensors own the app, the plans, the exercises and the class notes. You get a licence
  to use them (section 3), not ownership.
- You keep ownership of the content you create. You grant DBF a worldwide, non-exclusive, royalty-free
  licence to host, store, reproduce and display that content **for the purpose of operating the app
  and delivering coaching to you and your group**, and to keep records required for safety and law.
  This licence ends when your content is deleted, except for copies in backups and records we must
  keep.
- If a coach records a class you are in, you grant DBF the licence above for your appearance and
  voice in that recording, its transcript and the class notes made from it, for the same purposes.

## 13. Availability, changes and third-party services

We may change, suspend or discontinue features. We do not promise the app will be uninterrupted or
error-free. The app depends on third-party services (hosting, real-time video, speech-to-text, AI
drafting, push delivery, app-store billing, subscription management, crash reporting) and on your device, network and operating system.

## 14. Disclaimers and limitation of liability

To the fullest extent permitted by law:

- The app is provided **"as is" and "as available"**, without warranties of any kind, express or
  implied, including merchantability, fitness for a particular purpose and non-infringement.
- DBF is not liable for indirect, incidental, special, consequential, exemplary or punitive damages,
  or for lost profits, data or goodwill.
- DBF's total liability for any claim relating to the app is limited to the greater of
  `{{LIABILITY_CAP}}` or the amount you paid DBF for membership in the `{{LIABILITY_WINDOW}}` months
  before the claim.
- Nothing in these Terms excludes liability that cannot be excluded by law, including for death or
  personal injury caused by negligence or for fraud. Some jurisdictions do not allow some of these
  exclusions, so they may not apply to you.

`TODO_OWNER:` a lawyer must set `{{LIABILITY_CAP}}`, `{{LIABILITY_WINDOW}}`, and check whether a
consumer-law carve-out is needed in `{{GOVERNING_LAW}}`.

## 15. Indemnity

You agree to indemnify `{{LEGAL_ENTITY}}` against claims, damages and costs arising from your
content, your use of the app, or your breach of these Terms — except where the law does not allow it.

## 16. Governing law and disputes

These Terms are governed by the laws of `{{GOVERNING_LAW}}`, and disputes go to the courts of
`{{COURTS_VENUE}}`. `TODO_OWNER:` decide whether you want arbitration and a class-action waiver (a
US-specific choice a lawyer should make); if so it must be conspicuous and must be reflected here.

## 17. Changes to these Terms

We may update these Terms. We will change the effective date and, for material changes, tell you in
the app or by email before they take effect. Continuing to use the app after that means you accept
the new Terms.

## 18. Contact

`{{LEGAL_ENTITY}}` — `{{REGISTERED_ADDRESS}}` — support@dbf-fitness.com — https://dbf-fitness.com/

---

## Appendix — store requirement → clause, and where the app implements it

| Requirement | Clause here | Implemented in the app |
|---|---|---|
| Apple 1.2: zero-tolerance policy for objectionable content/abusive users (App Review's standard ask, not literal guideline text) | 4 | — |
| Apple 1.2: "a method for filtering objectionable material from being posted to the app" | 4 (prohibited content), 6 (removal) | **A curated word-list filter** (`src/features/moderation/contentFilter.ts` + `objectionableWords.ts`) on the three free-text fields other people see: the **sign-up display name** (`app/(auth)/sign-up.tsx`), the **coach bio** (`src/features/coaching/validators.ts`) and the **live-class title** (`src/features/liveClasses/scheduleForm.ts`); plus structural controls: private groups, known members, staff-only report text, coach-hosted classes — see `docs/store/app-store-connect.md` §6a |
| Apple 1.2 / Play UGC: mechanism to report offensive content | 5 | Report action on the community roster **and in the live class** (`src/features/community/*`, `src/features/moderation/ParticipantModeration.tsx`, `moderation_reports` table) |
| Apple 1.2 / Play UGC: ability to block abusive users | 5 | Block action on the community roster **and in the live class** (`user_blocks` table, `20260919130000_community_blocks_and_roster.sql`) |
| Apple 1.2: timely responses to concerns | 5 (24 hours) | staff review queue — **UNVERIFIED as a process**: the owner must actually staff it |
| Apple 1.2 / Play: published contact information | 18, support page | `docs/legal/support-page.md`, and in-app on Profile → **Legal & support** (`src/components/account/LegalSection.tsx`) |
| Play UGC: users accept terms before creating/uploading content | 1 | **Done.** Required checkbox with tappable Terms and Privacy links on sign-up; the submit button stays disabled until it is ticked (`src/components/legal/TermsCheckbox.tsx`, `app/(auth)/sign-up.tsx`). The acceptance is recorded in `terms_acceptances` via `accept_terms(TERMS_VERSION)`, and `TermsGate` (`src/features/legal/TermsGate.tsx`) re-prompts existing accounts on every version bump |
| Apple 5.1.1(v): in-app account deletion | 11 | Profile → Delete account (`supabase/functions/delete-account/`) |
| Live-class consent and recording rules | 8 | recordings are coach-initiated uploads (`recordings` table, `transcribe-recording` function) |
| Apple 3.1.1 / 3.1.2 and Play Payments: digital subscriptions sold through in-app purchase, with auto-renewal disclosure | 10 | RevenueCat paywall `app/subscribe.tsx` with Restore Purchases; entitlement decided server-side from `subscriptions` (written by the `revenuecat-webhook` Edge Function). **UNVERIFIED until the RevenueCat lane merges** — re-check that the paywall shows title, length, price, and links to these Terms and the Privacy Policy |
| Apple 3.1.2: functional link to Terms of Use (EULA) in the App Store metadata | 1 (Apple standard EULA) | App Store Connect: App Information → License Agreement, and a Terms link in the description — see `docs/store/app-store-connect.md` |
| Minimum age attestation | 2 | sign-up terms checkbox (`src/components/legal/TermsCheckbox.tsx`); 16+ in both store age declarations |
| Health disclaimer (Apple 1.4.1 / Play Health apps policy) | 9 | — |
