// Pure logic for the emailed 6-digit code flows (password reset and email confirmation):
// code normalisation and validation, the confirm-password rule, and member-facing copy for
// GoTrue's OTP, rate-limit and password errors. Kept out of the screens so every rule is
// unit-tested without a renderer, like authForm.ts.

import { classifyError, friendlyErrorMessage } from '../../components/friendlyError';
import { PASSWORD_MIN_LENGTH } from './authForm';

/** `[auth.email] otp_length` in supabase/config.toml; production must match (docs/deploy). */
export const EMAIL_CODE_LENGTH = 6;

/** Seconds before "Resend code" is offered again. GoTrue enforces its own floor server-side. */
export const RESEND_COOLDOWN_SECONDS = 60;

/**
 * Digits only, at most EMAIL_CODE_LENGTH of them, so a pasted "123 456" or "Code: 123456"
 * still lands as the six digits the server expects.
 */
export function normalizeEmailCode(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, EMAIL_CODE_LENGTH);
}

export function validateEmailCode(value: string): string | null {
  if (value.length === 0) return `Enter the ${EMAIL_CODE_LENGTH}-digit code from the email.`;
  if (value.length !== EMAIL_CODE_LENGTH) return `The code is ${EMAIL_CODE_LENGTH} digits.`;
  return null;
}

export function validatePasswordConfirmation(password: string, confirmation: string): string | null {
  if (confirmation.length === 0) return 'Type the new password again.';
  if (confirmation !== password) return 'The two passwords do not match.';
  return null;
}

export const RESET_SEND_FALLBACK = 'Could not send the code. Please try again.';
export const RESET_FALLBACK = 'Could not reset your password. Please try again.';
export const CONFIRM_FALLBACK = 'Could not confirm your email. Please try again.';
export const CONFIRM_RESEND_FALLBACK = 'Could not send a new code. Please try again.';

/**
 * Password reset, step 2: the same sentence whether or not the address has an account, so the
 * screen never reveals which emails are registered. GoTrue's `/recover` already answers 200 for
 * an unknown address; this copy keeps the app from undoing that.
 */
export function codeSentMessage(email: string): string {
  return `If ${email} has a DBF Fitness account, we have emailed it a ${EMAIL_CODE_LENGTH}-digit code. Enter it below with your new password.`;
}

/**
 * Email confirmation. Neutral too: with confirmations on, GoTrue answers a sign-up for an
 * address that is ALREADY registered exactly like a new one (and sends nothing), so the copy
 * covers both cases instead of promising an email that may not come.
 */
export function confirmationSentMessage(email: string): string {
  return `We have emailed a ${EMAIL_CODE_LENGTH}-digit code to ${email}. Enter it below to finish setting up your account. Already have an account? Sign in instead.`;
}

export const CODE_INVALID_MESSAGE =
  'That code is wrong or has expired. Check the newest email, or send a new code.';
export const RATE_LIMITED_MESSAGE = 'Too many attempts. Wait a minute and try again.';
export const SAME_PASSWORD_MESSAGE = 'Choose a password you have not used for this account before.';
export const WEAK_PASSWORD_MESSAGE = `Choose a stronger password, at least ${PASSWORD_MIN_LENGTH} characters long.`;

const CODE_INVALID = /otp_expired|token has expired|expired or is invalid|invalid otp|otp.*(invalid|expired)|token.*not found/i;
const RATE_LIMITED = /rate.?limit|too many|for security purposes|\b429\b/i;
const WEAK_PASSWORD = /weak_password|password should|password is known|weak password|at least \d+ characters/i;
const SAME_PASSWORD = /same_password|should be different from the old/i;
const RETRY_AFTER = /after (\d+) seconds?/i;

function textOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object') {
    const o = error as { message?: unknown; code?: unknown; status?: unknown };
    return [o.code, o.message, o.status]
      .filter((v) => typeof v === 'string' || typeof v === 'number')
      .join(' ');
  }
  return '';
}

function messageOf(error: unknown): string | null {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object') {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string') return message;
  }
  return null;
}

export function isRateLimitedError(error: unknown): boolean {
  return RATE_LIMITED.test(textOf(error));
}

/** GoTrue's "you can only request this after 37 seconds" → 37; null when it does not say. */
export function retryAfterSeconds(error: unknown): number | null {
  const match = RETRY_AFTER.exec(textOf(error));
  if (!match) return null;
  const seconds = Number(match[1]);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
}

/**
 * Copy for a failed code request, verification or password update.
 *
 * Named cases first (wrong/expired code, rate limit, weak or reused password); the shared
 * `friendlyErrorMessage` only gets the offline case, because its "auth" answer ("You are not
 * signed in") is nonsense on a screen whose whole job is signing in. Everything else is the
 * screen's own `fallback`, so raw server text never reaches the member.
 */
export function describeEmailCodeError(error: unknown, fallback: string): string {
  if (error == null) return fallback;
  const text = textOf(error);

  if (RATE_LIMITED.test(text)) {
    const seconds = retryAfterSeconds(error);
    return seconds != null
      ? `Too many attempts. Wait ${seconds} seconds and try again.`
      : RATE_LIMITED_MESSAGE;
  }
  if (CODE_INVALID.test(text)) return CODE_INVALID_MESSAGE;
  if (SAME_PASSWORD.test(text)) return SAME_PASSWORD_MESSAGE;
  if (WEAK_PASSWORD.test(text)) {
    // GoTrue's own sentence ("Password should be at least 10 characters.") names the hosted
    // minimum, which can be stricter than the local one, so it is the better copy when present.
    const message = messageOf(error);
    return message && /^password should/i.test(message.trim()) ? message.trim() : WEAK_PASSWORD_MESSAGE;
  }
  if (classifyError(error) === 'network') return friendlyErrorMessage(error, fallback);
  return fallback;
}
