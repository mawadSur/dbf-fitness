# DBF Fitness — Privacy Policy


**Effective date:** `November 26, 2026`

**Last updated:** `November 27, 2026`

**App:** DBF Fitness (iOS bundle id / Android package `com.dbffitnessllc.app`)

**Controller:** DBFfitness, LLC

**Contact:** dffitness99@gmail.com

---

## 1. Who this policy covers

DBF Fitness is a private coaching app. You can only use it with an account created with an email
address and password. There are three kinds of account:

- **Members** — people coached by a DBF coach.
- **Coaches** — staff who build plans, run live classes and publish class notes.
- **Admins** — staff who manage roles, memberships and moderation.

This policy explains what `DBFfitness, LLC` ("we") collects through the app, why, who processes it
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
| Membership status | whether your membership is active, past due or cancelled, and the date your paid period ends | `subscriptions` |
| Push notifications | your Expo push token and the platform (ios/android) of the device it belongs to | `push_tokens` |
| Crash and performance diagnostics | device model, OS version, app version, stack traces and performance traces | Sentry |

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

### 3.6 Membership status
Memberships are sold and collected by DBF **outside the app**. Your membership record holds the
**status** (`active` / `past_due` / `canceled`), the **end date of the paid period**, and an
optional internal reference.

**Payment records entered by staff.** When DBF records that you have paid, that action is logged in
a staff-only membership history (`subscription_events`) which can also hold the **amount and
currency** of the payment DBF received from you, together with who recorded it and when. This is a
bookkeeping note typed in by an administrator — it is **not** a card transaction and it is never
entered by you.
(see `docs/store/app-store-connect.md` §3 and `docs/store/google-play.md` §7).

**No card numbers, bank details or payment credentials are ever entered into or stored by the
app.** There is no payment form anywhere in the app and no payment processor is integrated.

### 3.7 Push notifications
If you allow notifications, the app registers an **Expo push token** and stores it with the platform
name so we can send you live-class reminders. Reminders are delivered through the **Expo push
service**, which hands them to **Apple Push Notification service (APNs)** or **Firebase Cloud
Messaging (FCM)**. You can turn notifications off in your device settings at any time.

### 3.8 Crash and performance diagnostics
We use **Sentry** (Functional Software, Inc., USA) as a processor to receive crash reports and
performance traces.

These contain the device model, OS version, app version and stack traces. They do not include your
name or email.

They are used only to fix bugs and are kept for 90 days.

---

## 4. What we do NOT collect

Checked against the code in this repository on 2026-09-21:

- **No advertising or tracking SDKs.** There is no analytics, attribution or advertising library in
  the app, and no advertising identifier is read. We do not track you across other companies' apps
  or websites.
- **No Firebase Crashlytics.** Crash and performance diagnostics go to Sentry only (see 3.8). Apple
  and Google may still give us aggregate, anonymous crash and performance data through App Store
  Connect and Play Console; that is standard platform reporting and is not linked to your account
  by us.
- **No location data.** The app never asks for or reads location.
- **No contacts, calendar, photo library or health-kit data.** The app does not integrate with Apple
  Health or Google Health Connect.
- **No profile photos.** The database has an unused `avatar_url` column; nothing in the app uploads
  or displays a profile picture today.
- **No card or bank data, and no payment processor.** The app has no payment form and integrates no
  payment SDK. The one money-shaped field that exists is a staff-typed amount in the membership
  history described in 3.6 — read that section, not this bullet, for the full picture.

---

## 5. Why we use your data (purposes)

| Purpose | Data used |
|---|---|
| Create and secure your account | email, password hash, role |
| Deliver coaching: show you your plan, let your coach follow your progress | profile, workout/diet activity, effort |
| Run live classes | class participation, live audio/video, membership status |
| Produce class notes from a coach's recording | recording file, transcript, drafted notes |
| Control access to live classes (active membership, 10-day grace period) | membership status and period end |
| Send live-class reminders | push token, platform, class schedule |
| Fix crashes and performance issues | crash reports and performance traces (Sentry) |
| Keep the community safe | blocks, reports, moderation decisions |
| Meet legal obligations and defend legal claims | any of the above, as required |

If you are in the European Union or the United Kingdom and have questions about the legal basis on which we process your data, email us at dffitness99@gmail.com.


---

## 6. Who processes your data (processors and sub-processors)

| Processor | What they process | Why |
|---|---|---|
| **Supabase** (`us-west-2 (West US, Oregon)`) | everything stored: auth, database, private file storage, server functions, realtime | our hosting and backend |
| **Agora** | live audio and video during a class; a per-class channel name and a numeric user id derived from your account id | real-time video for live classes |
| **Deepgram** | the audio/video of a coach-uploaded recording (fetched by Deepgram from a short-lived signed URL) and the transcript it returns | speech-to-text |
| **Anthropic** | the text transcript of a coach-uploaded recording | drafting class notes for the coach to review |
| **Expo** (Expo push service) | your push token and the notification text | delivering push notifications |
| **Apple (APNs) / Google (FCM)** | your push token and the notification text | final delivery to your device |
| **Sentry** (Functional Software, Inc., USA) | crash reports and performance traces: device model, OS version, app version, stack traces | crash and performance diagnostics |
| `Supabase Auth` | your email address | sending account emails (confirmation, password reset) |

---

## 7. How long we keep it

| Data | Retention |
|---|---|
| Account, profile, training/nutrition history | for as long as your account exists |
| Live-class participation records | for as long as your account exists |
| Class recordings and transcripts | 12 months, after which we delete them. If you need to be removed from a recording sooner, email us |
| Moderation reports | 24 months, or longer if needed to investigate safety issues or defend legal claims |
| Push tokens | until you delete your account, or the token stops working |
| Crash and performance diagnostics (Sentry) | 90 days |
| Backups | hosted-provider backups, typically retained for at least 7 days |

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

- **Content other people created about you** — for example a report another member filed naming you,
  or a coach's recording/transcript/notes that you appear in. Those belong to the other account.
- **Backups**, until they age out (see 7).
- To be removed from a coach's recording, email dffitness99@gmail.com. We will handle the request within 30 days.

You can also email `dffitness99@gmail.com` and we will delete the account for you.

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

Our backend runs in `us-west-2 (West US, Oregon)`. Agora, Deepgram, Anthropic, Expo, Apple, Google
and Sentry process data in the countries where they operate, which may be outside your country.
If you are in the EU or UK and have questions about international transfers, email dffitness99@gmail.com.

---

## 12. Your rights

Depending on where you live you may have the right to access, correct, delete, restrict or object to
our use of your data, to data portability, and to complain to your data-protection regulator. Email
`dffitness99@gmail.com`. We answer within 30 days.

---

## 13. Security

- All traffic between the app and our backend uses HTTPS/TLS.
- Database access is protected by row-level security: members can only read their own records and
  what their coach shares with them.
- Class recordings sit in a **private** storage bucket; nobody can read a file by guessing its URL.
- Server-side keys (Agora certificate, Deepgram, Anthropic) live only in server-side secrets and are
  never shipped inside the app.
- No security is perfect; we cannot guarantee absolute security.

---

## 14. Changes to this policy

If we change this policy we will update the "Last updated" date and, for material changes, tell you
in the app or by email before the change takes effect.

---

## 15. Contact

`DBFfitness, LLC`
`dffitness99@gmail.com`
Website: https://dbf-fitness.com/

---
