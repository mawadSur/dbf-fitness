/**
 * Legal document versions, public URLs and the support contact.
 *
 * ONE source of truth: the sign-up checkbox, the TermsGate, the profile
 * LegalSection and the store listings all read from here, so a version bump is
 * a one-line change that automatically re-prompts every signed-in user.
 *
 * TODO_OWNER: the three URLs below MUST be live, publicly reachable pages before
 * submission — App Store Connect and Play Console both fetch them, and a 404
 * privacy-policy URL is an automatic rejection. The defaults point at
 * https://dbf-fitness.com/ paths that DO NOT EXIST YET. Drafts of the content
 * live in docs/legal/ (lane L1a). Either host those drafts at these paths or
 * override each URL per build profile in eas.json.
 */

/**
 * Bump this whenever docs/legal/terms-of-service.md or privacy-policy.md change
 * materially. Every signed-in user is re-prompted by TermsGate on the next launch.
 * Format: ISO date of the document's effective date.
 */
export const TERMS_VERSION = '2026-09-21';

/** Marketing site root. TODO_OWNER: confirm this is the canonical domain. */
const SITE_ROOT = 'https://dbf-fitness.com';

function envUrl(value: string | undefined, fallback: string): string {
  const trimmed = value?.trim();
  return trimmed ? trimmed : fallback;
}

/**
 * Public URL of the privacy policy. Submitted to BOTH stores as the
 * "Privacy Policy URL" and linked from sign-up and Profile.
 */
export const PRIVACY_URL = envUrl(process.env.EXPO_PUBLIC_PRIVACY_URL, `${SITE_ROOT}/privacy`);

/** Public URL of the terms of service / EULA (Apple guideline 1.2 expects one for UGC apps). */
export const TERMS_URL = envUrl(process.env.EXPO_PUBLIC_TERMS_URL, `${SITE_ROOT}/terms`);

/** Public support page URL. Required by App Store Connect ("Support URL") and Play. */
export const SUPPORT_URL = envUrl(process.env.EXPO_PUBLIC_SUPPORT_URL, `${SITE_ROOT}/support`);

/**
 * Support mailbox. TODO_OWNER: must be a monitored inbox — the terms promise a
 * 24-hour response to abuse reports (Apple guideline 1.2) and both stores
 * publish this address on the listing.
 */
export const SUPPORT_EMAIL = envUrl(process.env.EXPO_PUBLIC_SUPPORT_EMAIL, 'support@dbf-fitness.com');

/** Product name as it appears in legal copy and store listings. */
export const PRODUCT_NAME = 'DBF Fitness';

/**
 * Builds a `mailto:` URL with an encoded subject and body. Returned as a string
 * so callers can hand it to `Linking.openURL` and handle the failure themselves
 * (a device with no mail client configured rejects the open).
 */
export function supportMailto(subject: string, body?: string): string {
  const params = [`subject=${encodeURIComponent(subject)}`];
  if (body) params.push(`body=${encodeURIComponent(body)}`);
  return `mailto:${SUPPORT_EMAIL}?${params.join('&')}`;
}

/** Subject line used by the "Contact support" row on Profile. */
export const SUPPORT_SUBJECT = `${PRODUCT_NAME} support request`;

/** Subject line used by the "Report a problem" row on Profile. */
export const PROBLEM_SUBJECT = `${PRODUCT_NAME} problem report`;

/**
 * Prefilled body for "Report a problem". Deliberately asks for the app version
 * and the device, because a bug report without them costs a round trip.
 */
export const PROBLEM_BODY =
  'Describe what happened (and what you expected instead):\n\n\n' +
  '--- please keep the lines below ---\n' +
  'App version:\nDevice:\n';
