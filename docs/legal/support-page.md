<!-- site:exclude-start -->
# DBF Fitness — Support page content (DRAFT)

> This is the copy for the public **Support URL** that both stores require. Publish it at
> `{{SUPPORT_URL}}` (live at https://help.dbf-fitness.com/support). It must be public, load without a
> login, and stay live — App Store Connect requires a Support URL on the product page, and Apple
> Guideline 1.2 requires "published contact information so users can easily reach you"
> (https://developer.apple.com/app-store/review/guidelines/ — re-verify at submission).
>
> Every `{{PLACEHOLDER}}` / `TODO_OWNER:` must be filled before publishing. All in-app steps below
> were checked against the code on 2026-09-21; the subscription answers were rewritten on
> 2026-10-12 for in-app subscriptions (RevenueCat) and must be re-checked against the paywall
> (`app/subscribe.tsx`) once it merges.
>
> **Google Play account-deletion URL.** Play's Data safety form requires a web page where users can
> request account deletion without reinstalling the app. That is the **Delete your account**
> section below, published with the anchor `#delete-account` — give Play
> `{{SUPPORT_URL}}#delete-account`. Keep the heading's anchor stable.
>
> Everything under **Notes for the owner** at the end is internal and is **not** published on the
> public site (`site/support.html`).

---
<!-- site:exclude-end -->

# DBF Fitness — Support

## Contact us

- **Email:** support@dbf-fitness.com — the fastest way to reach us.
- **Phone / WhatsApp:** `{{SUPPORT_PHONE}}` (`TODO_OWNER:` include or delete this line)
- **Postal address:** `{{LEGAL_ENTITY}}`, `{{REGISTERED_ADDRESS}}`
- **Website:** https://dbf-fitness.com/

### How fast we reply

| Request | We respond within |
|---|---|
| A report of abuse, harassment or objectionable content | **24 hours** |
| Account access problems (can't sign in, can't join a class) | `{{SUPPORT_SLA_ACCOUNT}}` (`TODO_OWNER:` e.g. 1 business day) |
| Data requests (access, correction, deletion) | `{{RIGHTS_RESPONSE_DAYS}}` days |
| Everything else | `{{SUPPORT_SLA_GENERAL}}` (`TODO_OWNER:` e.g. 2 business days) |

If you are in immediate danger, contact your local emergency services first.

---

## Frequently asked questions

### What is DBF Fitness?
A private app for DBF members and coaches. Your coach builds your workout and nutrition plan, you
tick items off as you go, and you join your coach's live classes from your phone.

### Who can use it?
DBF members and DBF staff aged 16 or over. You need an account, and a coach.

### How do I sign up?
Open the app, tap **Create account**, and enter your name, email and a password. Then tick **both
boxes**: the one **agreeing to the Terms of Service and Privacy Policy**, and **I am 16 or older** —
the **Create account** button stays greyed out until both are ticked. You can read both documents
first by tapping their names in that sentence; they open in your browser. We then email you a
**6-digit code**: type it into the app to confirm your email, and you are in. If your gym gave you
an account already, just sign in.

### The "Create account" button is greyed out
The most likely reasons, in order: the **agree to the Terms and Privacy Policy** box is not ticked,
the **I am 16 or older** box is not ticked, a field is still empty, or the password is too short.
The app shows a short message under whichever one is the problem.

### The app is asking me to accept the Terms again
We do that whenever the Terms of Service or the Privacy Policy change in a way that matters, so
nobody is held to a document they have not seen. Tap the links to read what changed, then
**Accept and continue**. If you would rather not accept, **Sign out** on the same screen; your
account and your training history stay exactly as they are, and you can accept next time you
sign in. Your membership is not affected either way.

### I didn't get the confirmation email
Check your spam folder first. Then tap **Resend code** on the **Confirm your email** screen (it
becomes available a minute after the last email). Closed the app before entering the code? Sign
in with your email and password and tap **Enter confirmation code**. Codes expire, so always use
the newest one. Still nothing? Email support@dbf-fitness.com from the address you signed up with.

### I forgot my password
On the sign-in screen, tap **Forgot password?** and enter your email. If it has a DBF Fitness
account, we email it a **6-digit code**. Type the code into the app, choose a new password and
type it again to confirm; you are then signed in. No code? Check your spam folder, then tap
**Resend code** (available a minute after the last email). Codes expire, so use the newest one.
For your privacy the app never says whether an email has an account.

### How do I pick a coach?
Profile tab → **Choose your coach**. You can see each coach's bio and specialties and pick one who
is accepting members.

### How do I join a live class?
Community tab → **Live** → open the class → **Join**. Your phone will ask for camera and microphone
permission the first time. Classes only open near their start time.

### Why does it say I need an active membership?
Live classes are for members with an active DBF membership. If a renewal payment is late you keep
access for a **10-day grace period** and you will see a reminder when you join. After that, live
classes are locked until your membership is active again. Everything else in the app keeps working.

### How do I subscribe?
In the app, open the subscription screen (it appears when you try to join a live class without an
active membership) and tap Subscribe. The membership is **monthly** (US$9.99 per month in the
United States; the screen shows your local price). Payment goes through **Apple** on iPhone or
**Google Play** on Android, using the payment method on your Apple ID or Google account — the app
never asks for card details. Your subscription **renews automatically every month** unless you
cancel at least 24 hours before the end of the current period. If DBF arranged your membership for
you at the gym, you do not need to subscribe in the app.

### I bought the old DBF Fitness app — how do I get my free month?
Buyers of the previous paid version get **one month of membership free**. We email you a one-time
code from Apple (an Offer Code) or Google Play (a promo code). **First create your account in the new
app and sign in**, then open the subscription screen and tap **Redeem a code** (or tap the link in the
email) — the App Store or Google Play checks the code. Redeemed before signing in? Sign in, open the
subscription screen and tap **Restore purchases**. After the free month you are charged US$9.99 per month (or the local price shown) unless you
cancel at least 24 hours before the free month ends. Did not get a code, or it does not work? Email
support@dbf-fitness.com from the address you used for the old app.

### How do I cancel or change my subscription?
Subscriptions are billed by Apple or Google, so you manage them there:
- iPhone: **Settings → your name → Subscriptions → DBF Fitness**.
- Android: **Play Store → your profile → Payments & subscriptions → Subscriptions → DBF Fitness**.

Cancelling stops the next renewal; you keep access until the end of the period you already paid for.

### I already paid but the app says I'm not a member
Sign in with the **same DBF account** you subscribed with, then tap **Restore purchases** on the
subscription screen. It can take a minute for a new purchase to show up. Still stuck? Email
support@dbf-fitness.com with the date of purchase and whether it was on iPhone or Android.

### Can I get a refund?
In-app purchases are refunded by the store, under its own policy: request one from Apple at
https://reportaproblem.apple.com or from Google Play at
https://support.google.com/googleplay/answer/2479637. DBF cannot refund a store purchase itself.

### The camera or microphone doesn't work in a class
- iPhone: Settings → DBF Fitness → turn on **Camera** and **Microphone**.
- Android: Settings → Apps → DBF Fitness → Permissions → allow **Camera** and **Microphone**.
Then rejoin the class. You can also join with camera and microphone off and just watch.

### I'm not getting notifications
Allow notifications for DBF Fitness in your phone's settings (iPhone: Settings → DBF Fitness →
Notifications; Android: Settings → Apps → DBF Fitness → Notifications), then open the app once so it
can register your device.

### Are live classes recorded?
Not automatically. A coach may upload a recording of a class so that class notes can be made from
it, and must tell the class before recording. If you do not want to be recorded, tell your coach
before the class starts.

### How are class notes made?
From a coach's uploaded recording: an automated speech-to-text service produces a transcript, an AI
service drafts notes from that transcript, and **a coach reviews and edits the notes before they are
published**. Notes are general fitness guidance, not medical advice.

---

## Report abuse or objectionable content

We have **zero tolerance** for harassment, hate, sexual content, threats or any abusive behaviour —
in a live class, in your display name, or anywhere else in the app.

**In the app:**
1. Open the **Community** tab and open your group.
2. Find the person in the roster and tap **Report**.
3. Choose a reason — *Harassment*, *Spam*, *Inappropriate content* or *Other* — add details if you
   want (up to 500 characters) and send. You will see "Report sent. Thanks for keeping the group
   safe."

**Block someone:** same roster row → **Block** → **Yes, block**. You stop seeing each other in group
rosters immediately. Blocking is instant and does not need our approval.

**By email:** support@dbf-fitness.com — tell us who, what happened and when.

**What we do:** DBF staff review every report and act within **24 hours**. Depending on what
happened we may remove content, warn the person, remove them from a group or class, suspend them, or
delete their account. We act faster, without notice, when someone is at risk.

---

## Delete your account {#delete-account}

You can delete your DBF Fitness account **in the app** or **by email** — you do not need the app
installed to ask us.

### In the app
1. Open the **Profile** tab.
2. Scroll to **Danger zone** and tap **Delete account**.
3. Enter your current password and type `DELETE` (capital letters) in the confirmation field.
4. Tap **Permanently delete**.

You are signed out immediately and the account is deleted straight away. **This cannot be undone.**

### Without the app (web request)
Email **support@dbf-fitness.com** **from the email address on your account**, with the subject
**"Delete my account"**. We only act on requests sent from the account's own address (or that we
can otherwise confirm are from you), so nobody can delete your account for you. We reply to
confirm, and we complete the deletion within `{{RIGHTS_RESPONSE_DAYS}}` days of your request
(`TODO_OWNER:` set the number, e.g. 30, and keep it equal to the Privacy Policy §12).

### What is deleted
Your login (email and password), your profile, your workout and exercise completions, your effort
and milestones, your diet check-ins, your group memberships, the blocks and reports you created,
your live-class attendance records, your push notification tokens, your membership record and its
history, and any files you uploaded.

### What is kept, and for how long
- Content other people created that mentions you — for example a coach's class recording,
  transcript or notes in which you appear. If you need to be removed from a coach's recording,
  email support@dbf-fitness.com.
- Copies in our backups, until they age out (`{{BACKUP_RETENTION}}`, `TODO_OWNER:` e.g. 7 days).
- Records the law requires us to keep, such as payment records (`TODO_OWNER:` confirm what applies
  and for how long).
- Apple or Google keep their own record of any in-app purchase under their own policies.

### Your subscription is not cancelled automatically
**Deleting your account does not cancel an in-app subscription**, because Apple or Google bills it.
Cancel it first in your Apple ID or Google Play subscriptions (see *How do I cancel or change my
subscription?* above), or you may be charged again. A membership DBF arranged for you at the gym is
also separate — contact DBF to end it.

---

## Privacy and terms

- Privacy Policy: `{{PRIVACY_POLICY_URL}}`
- Terms of Service: `{{TERMS_URL}}`

## Health notice

DBF Fitness is not a medical service and does not give medical advice. Talk to a doctor before
starting or changing an exercise or nutrition programme, and stop and get help if you feel unwell.

<!-- site:exclude-start -->
---

## Notes for the owner (delete before publishing)

- support@dbf-fitness.com must be **monitored daily** — the 24-hour abuse commitment is quoted in the
  Terms, in this page and in the App Review notes, and Apple checks it when it is claimed.
- Use the **same** URL for the Support URL field in App Store Connect and the Support email/website
  in Play Console's store listing.
- The **Delete your account** section is the account-deletion web URL for Play's Data safety form
  (`{{SUPPORT_URL}}#delete-account`). Do not rename its anchor without updating Play Console.
- Email deletion requests are a **manual** process: verify the sender matches the account email,
  delete the user in Supabase Dashboard → Authentication → Users (the profile and all member data
  cascade, as with the in-app function), delete the user's objects under `recordings/<uid>/`, then
  reply to confirm. `TODO_OWNER:` also delete the RevenueCat customer and any Sentry events for that
  user id, and log the request date to show the response time was met.
- FAQ steps verified in code on 2026-09-21: report flow `src/components/community/PersonRow.tsx` +
  `src/components/community/ReportPanel.tsx`, reasons `src/features/community/reportReasons.ts`
  (`Harassment`, `Spam`, `Inappropriate content`, `Other`; 500-character detail limit); block flow
  `PersonRow.tsx` ("Yes, block"); deletion flow `src/components/account/DangerZone.tsx` +
  `DeleteAccountPanel.tsx` (labels "Delete account", "Your password", "Type DELETE to confirm",
  "Permanently delete") calling `supabase/functions/delete-account`; coach picker
  `app/(tabs)/profile.tsx` ("Choose your coach"); grace period = 10 days
  (`supabase/migrations/20260919150000_subscriptions_and_live_access.sql`).
- Sign-up confirmation and password-reset FAQ verified in code on 2026-10-12:
  `app/(auth)/verify-email.tsx` ("Confirm your email", "Resend code", 60 s cooldown),
  `app/(auth)/forgot-password.tsx` ("Forgot password?", "Reset password"), and the sign-in
  "Enter confirmation code" button. Both need `{{ .Token }}` in the hosted email templates
  (`docs/deploy/production.md`, A4).
- **UNVERIFIED:** the wording of the notification and permission paths in iOS/Android Settings
  depends on the OS version; re-check on a real device before publishing.
<!-- site:exclude-end -->
