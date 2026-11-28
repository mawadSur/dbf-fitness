# DBF Fitness: store listing pack (final values)

Prepared 2026-11-27. App `com.dbffitnessllc.app`, v1.0.0. iOS build 2 is on TestFlight. Android AAB versionCode 4 is from EAS build 478b9ed4.
Publisher: **DBFfitness, LLC**. Support email: **dffitness99@gmail.com**.
Long-form reasoning for every answer is in `docs/store/app-store-connect.md` and `docs/store/google-play.md`. This file holds the filled-in values, updated for Sentry and FCM, which were added after those docs were written.

## URLs (all return HTTP 200)
- Privacy policy: https://site-mawadsurs-projects.vercel.app/privacy
- Terms / EULA: https://site-mawadsurs-projects.vercel.app/terms
- Support: https://site-mawadsurs-projects.vercel.app/support
- Marketing: https://site-mawadsurs-projects.vercel.app/

> ⚠️ **Before you submit to either store:** the live privacy policy still says *"No crash-reporting or performance SDK (no Sentry …) is installed"*. That is no longer true, because Sentry ships in build 2 and Android versionCode 4. Update `site/privacy.html` (and `docs/legal/privacy-policy.md`) so it names Sentry (Functional Software, Inc., US) as a processor of crash and performance diagnostics, then redeploy the Vercel site. The store disclosures below already include Sentry.

---
## Apple App Store (App Store Connect app 6839847834)

| Field | Value | Status |
|---|---|---|
| App name | `DBF Fitness App` (existing record name; "DBF Fitness" was not used) | already set |
| Subtitle (30) | `Coach, live classes, progress` (29) | ✅ uploaded |
| Primary category | Health & Fitness | ✅ uploaded |
| Secondary category | none | — |
| Content rights | Does not use third-party content | ✅ uploaded |
| Privacy Policy URL | https://site-mawadsurs-projects.vercel.app/privacy | ✅ uploaded |
| Support URL | https://site-mawadsurs-projects.vercel.app/support | ✅ uploaded |
| Marketing URL | https://site-mawadsurs-projects.vercel.app/ | ✅ uploaded |
| Version | 1.0.0 (changed from 1.0 to match the build) | ✅ uploaded |
| Build | 1.0.0 (2) | ✅ attached to the version |
| Copyright | `2026 DBFfitness, LLC` | ✅ uploaded |
| Release | Manual release after approval | ✅ set |
| Price | Free (base territory USA) | ✅ set |
| Availability / territories | **owner decision** | ❌ not set |
| Age rating | new questionnaire answered, minimum age override **16+** | ✅ uploaded |
| App Privacy labels | see below | ❌ console only (no API) |
| App Review info + demo accounts | see below | ❌ needs prod demo accounts |
| Screenshots 6.9" (1290×2796) ×6 | `store-assets/ios/01..06-*.png` | ✅ uploaded, all COMPLETE |

### Promotional text (170)
```
Your coach, your plan, your group — now with live classes you can join from anywhere. Tick off workouts and meals, and get the notes after every session.
```
### Keywords (100), 99 chars
```
gym,coach,workout,training,live,class,plan,diet,checkin,progress,trainer,strength,group,deen,family
```
### Description
```
DBF Fitness is the private coaching app for DBF members.

Your coach builds your plan. You follow it on your phone. Everything you and your coach need lives in one place — no spreadsheets, no lost messages.

YOUR WORKOUT PLAN
See the day your coach planned for you, exercise by exercise, with sets, reps and notes. Tick each exercise off as you finish it and mark the day done. Your coach sees your progress as it happens.

YOUR NUTRITION PLAN
Your diet plan, split into daily items you can check off. Simple daily accountability, not calorie maths.

LIVE CLASSES
Join your coach's live class from your phone. See your coach and your group, train together, and pick up the notes afterwards. Classes are for members with an active membership.

CLASS NOTES
After a session your coach publishes the notes: what was covered, the cues that mattered, what to work on next. Read them whenever you like.

YOUR GROUP
See who else trains with your coach and who is online. Report or block anyone who behaves badly — we review every report within 24 hours.

EFFORT AND MILESTONES
Log effort, watch milestones land, and look back at the calendar to see the weeks you showed up.

MEMBERSHIP
DBF memberships are arranged directly with DBF. The app never asks for payment details; it just shows whether your membership is active.

IMPORTANT
DBF Fitness is not a medical service and does not give medical advice. Talk to a doctor before starting or changing any exercise or nutrition programme, and stop if you feel unwell.

An account is required. DBF Fitness is for DBF members and coaches, aged 16 and over.

Privacy Policy: https://site-mawadsurs-projects.vercel.app/privacy
Terms of Service: https://site-mawadsurs-projects.vercel.app/terms
Support: dffitness99@gmail.com
```
### What's New
```
First release of DBF Fitness.
```

### Age rating answers (uploaded via API)
- User-generated content: **Yes**. Messaging and chat: **Yes** (live audio/video). Health or wellness topics: **Yes**.
- Social media, unrestricted web access, advertising, parental controls, age assurance, gambling, loot boxes, dating, shared location: **No**.
- Medical/treatment info, profanity, horror, mature themes, alcohol/tobacco/drugs, sexual content/nudity, all violence, guns, contests, simulated gambling: **None**.
- Age-rating override: **16+**. This matches the Privacy Policy's minimum age of 16.

### App Privacy ("nutrition label"). Enter these in App Store Connect → App Privacy
Data used to track you: **No** (no ads, no ad/attribution SDK, no data brokers).
| Data type | Linked to user | Tracking | Purpose |
|---|---|---|---|
| Contact Info → Email Address | Yes | No | App Functionality |
| Contact Info → Name | Yes | No | App Functionality |
| Health & Fitness → Fitness | Yes | No | App Functionality |
| User Content → Audio Data | Yes | No | App Functionality |
| User Content → Photos or Videos | Yes | No | App Functionality |
| User Content → Other User Content | Yes | No | App Functionality |
| Identifiers → User ID | Yes | No | App Functionality |
| Usage Data → Product Interaction | Yes | No | App Functionality |
| Other Data → Other Data Types (device timezone) | Yes | No | App Functionality |
| **Diagnostics → Crash Data** (Sentry) | **No** (no Sentry.setUser, sendDefaultPii off) | No | App Functionality |
| **Diagnostics → Performance Data** (Sentry tracing at 20%) | **No** | No | App Functionality |
Not collected: Location, Contacts, Browsing/Search History, Financial Info, Purchases, Sensitive Info, Body, Surroundings, Advertising Data.
Push: the Expo/APNs/FCM push token is tied to the account, so it is covered by Identifiers → User ID and App Functionality.

### Export compliance
`ITSAppUsesNonExemptEncryption=false` is in the build, and ASC shows usesNonExemptEncryption=false, so there is nothing to answer.

---
## Google Play (account "Sur Consulting" 6412248412421135947, **not verified yet**)

| Field | Value |
|---|---|
| App name (30) | `DBF Fitness` |
| Short description (80) | `Your coach's plan, live classes and class notes — all in one app.` (65) |
| Category | Health & Fitness |
| Tags | Fitness, Personal training, Workout |
| Contact email | dffitness99@gmail.com |
| Website | https://site-mawadsurs-projects.vercel.app/support |
| Privacy policy | https://site-mawadsurs-projects.vercel.app/privacy |
| App / Free / Ads | App · Free · No ads |
| App icon 512×512 | `store-assets/android/play-icon-512.png` |
| Feature graphic 1024×500 | `store-assets/android/feature-graphic-1024x500.png` |
| Phone screenshots 1080×1920 ×6 | `store-assets/android/01..06-*.png` (versions without captions are in `android/plain/`) |

### Full description
```
DBF Fitness is the private coaching app for DBF members.

Your coach builds your plan. You follow it on your phone. Everything you and your coach need lives in one place — no spreadsheets, no lost messages.

YOUR WORKOUT PLAN
See the day your coach planned for you, exercise by exercise, with sets, reps and notes. Tick each exercise off as you finish it and mark the day done. Your coach sees your progress as it happens.

YOUR NUTRITION PLAN
Your diet plan, split into daily items you can check off. Simple daily accountability, not calorie maths.

LIVE CLASSES
Join your coach's live class from your phone. See your coach and your group, train together, and pick up the notes afterwards. Live classes are for members with an active DBF membership.

CLASS NOTES
After a session your coach publishes the notes: what was covered, the cues that mattered, what to work on next. Read them whenever you like.

YOUR GROUP
See who else trains with your coach and who is online. Report or block anyone who behaves badly — we review every report within 24 hours.

EFFORT AND MILESTONES
Log effort, watch milestones land, and look back at the calendar to see the weeks you showed up.

MEMBERSHIP AND PAYMENT
DBF memberships are arranged and paid directly with DBF, outside the app. The app never asks for payment details — it only shows whether your membership is active.

PERMISSIONS
Camera and microphone are used only while you are in a live class, and only if you allow them. Notifications are used only to remind you that a class is starting.

IMPORTANT
DBF Fitness is not a medical service and does not give medical advice. Talk to a doctor before starting or changing any exercise or nutrition programme, and stop if you feel unwell.

An account is required. DBF Fitness is for DBF members and coaches, aged 16 and over.

Privacy Policy: https://site-mawadsurs-projects.vercel.app/privacy
Terms of Service: https://site-mawadsurs-projects.vercel.app/terms
Support: dffitness99@gmail.com
```

### App content declarations
- Ads: **No**. App access: **restricted** (give the demo member and coach logins). News: No. COVID: No. Government: No. Financial features: **No**.
- Advertising ID: **No** (no AD_ID permission).
- Target audience: **16–17 and 18+ only**. Appeals to children: No.
- Content rating (IARC), category "Utility, Productivity, Communication, or Other": violence, sexuality, profanity, drugs, gambling and horror are all **No**. Users interact/exchange content: **Yes**. Shares location: **No**. Digital purchases: **No**. UGC shared publicly: **No** (private groups). Moderation: **Yes**.
- Health apps: **Yes**, Activity & Fitness plus Nutrition & Weight Management. Medical: No. Medical device: No. Research: No.

### Data safety
Encrypted in transit: **Yes**. Users can request deletion: **Yes** (in app: Profile → Danger zone → Delete account; or email dffitness99@gmail.com; web URL https://site-mawadsurs-projects.vercel.app/support). Independent security review: No.
| Type | Collected | Shared | Required/Optional | Purpose |
|---|---|---|---|---|
| Personal info → Name | Yes | No | Required | App functionality |
| Personal info → Email address | Yes | No | Required | App functionality, Account management |
| Personal info → User IDs | Yes | No | Required | App functionality |
| Health and fitness → Fitness info | Yes | No | Required | App functionality |
| Photos and videos → Videos | Yes | No | Optional | App functionality |
| Audio → Voice or sound recordings | Yes | No | Optional | App functionality |
| App activity → App interactions | Yes | No | Required | App functionality |
| App activity → Other user-generated content | Yes | No | Required | App functionality |
| App activity → Other actions (timezone) | Yes | No | Required | App functionality |
| Device or other IDs (FCM/Expo push token) | Yes | No | Optional | App functionality |
| **App info and performance → Crash logs** (Sentry) | **Yes** | No | Required | App functionality (analytics optional) |
| **App info and performance → Diagnostics** (Sentry performance) | **Yes** | No | Required | App functionality |
Not collected: Location, Messages, Contacts, Calendar, Files and docs, Web browsing, Financial info.

### Permissions (from app.json)
CAMERA, RECORD_AUDIO, MODIFY_AUDIO_SETTINGS, BLUETOOTH_CONNECT: live classes only. POST_NOTIFICATIONS: class reminders. None of these needs a sensitive-permission declaration.

---
## Screenshot set (same order on both stores)
1. Home: "Your coach's plan, every day"
2. Workout day: "Tick off every exercise"
3. Live classes: "Train live with your coach"
4. Food: "Your nutrition plan, ticked off"
5. Calendar: "See the weeks you showed up"
6. Community: "Train with your group"

The screenshots were captured from the real app UI (Expo web renderer, local Supabase seed data for demo member "Jordan Lee") at exact device sizes, with a status bar and caption frame added on top. The capture script is `store-assets/capture.ts`. Source frames are in `store-assets/raw/`.
