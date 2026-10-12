// Admin TOTP step-up: enrolment, verification and the "mfa_required" retry.
//
// Server policy (unchanged, see public.admin_gate() / public.admin_mfa_required() in
// supabase/migrations/20260921130000_admin_payments.sql): an admin WITH a verified TOTP factor
// must call the admin RPCs with an aal2 JWT, or they raise 42501 `mfa_required`. An admin with
// no factor still passes at aal1. So this module does two things:
//   1. lets an admin enrol (and remove) an authenticator — app/admin/security.tsx;
//   2. turns an `mfa_required` failure into a code prompt, upgrades the session to aal2 with
//      supabase.auth.mfa.challengeAndVerify, and retries — see useMfaStepUp().
//
// Every function throws on failure, like ./api. Screens render mfaErrorMessage(error).

import { supabase } from '../../services/supabase/client';
import { friendlyErrorMessage } from '../../components/friendlyError';

export type TotpFactor = {
  id: string;
  friendlyName: string | null;
  verified: boolean;
  createdAt: string | null;
};

/** What an admin needs on screen to add the factor to an authenticator app. */
export type TotpEnrollment = {
  factorId: string;
  /** SVG markup of the QR code, as returned by GoTrue. Render with SvgXml; never log it. */
  qrCodeSvg: string;
  /** The same secret in text form, for typing in by hand. Never log it. */
  secret: string;
};

/** Six digits, nothing else — what every authenticator app shows. */
export const TOTP_CODE_LENGTH = 6;

/** Strips the spaces and dashes people paste in ("123 456") and checks the result. */
export function normalizeTotpCode(input: string): string | null {
  const digits = input.replace(/[\s-]/g, '');
  return new RegExp(`^\\d{${TOTP_CODE_LENGTH}}$`).test(digits) ? digits : null;
}

function str(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

/** Every TOTP factor on the account, verified or not. */
export async function listTotpFactors(): Promise<TotpFactor[]> {
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) throw error;
  const all = Array.isArray(data?.all) ? data.all : [];
  return all
    .filter((factor) => factor.factor_type === 'totp')
    .map((factor) => ({
      id: factor.id,
      friendlyName: str(factor.friendly_name),
      verified: factor.status === 'verified',
      createdAt: str(factor.created_at),
    }));
}

/**
 * Starts enrolment of a new TOTP factor (unverified until `verifyTotpEnrollment`).
 *
 * Any UNVERIFIED leftovers from an abandoned attempt are removed first: they can never be used,
 * and GoTrue refuses a second factor with the same friendly name (`mfa_factor_name_conflict`),
 * which would otherwise lock the admin out of retrying.
 */
export async function enrollTotp(friendlyName = 'DBF admin authenticator'): Promise<TotpEnrollment> {
  const existing = await listTotpFactors();
  for (const stale of existing.filter((factor) => !factor.verified)) {
    const { error } = await supabase.auth.mfa.unenroll({ factorId: stale.id });
    if (error) throw error;
  }

  const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName });
  if (error) throw error;
  const qrCodeSvg = str(data?.totp?.qr_code);
  const secret = str(data?.totp?.secret);
  if (!data?.id || !qrCodeSvg || !secret) throw new Error('enroll_incomplete');
  return { factorId: data.id, qrCodeSvg, secret };
}

/**
 * Challenge + verify in one call. On success GoTrue issues an aal2 session, which supabase-js
 * stores, so the very next RPC carries the upgraded JWT.
 */
async function challengeAndVerify(factorId: string, code: string): Promise<void> {
  const digits = normalizeTotpCode(code);
  if (!digits) throw new Error('invalid_code_format');
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: digits });
  if (error) throw error;
}

/** Confirms a just-enrolled factor with the first code from the authenticator app. */
export function verifyTotpEnrollment(factorId: string, code: string): Promise<void> {
  return challengeAndVerify(factorId, code);
}

/**
 * Step-up for an admin who already HAS a verified factor: upgrades the session to aal2 with the
 * first verified TOTP factor. Throws `no_verified_factor` when there is none.
 */
export async function stepUpWithTotp(code: string): Promise<void> {
  const factor = (await listTotpFactors()).find((f) => f.verified);
  if (!factor) throw new Error('no_verified_factor');
  await challengeAndVerify(factor.id, code);
}

/**
 * Removes a factor. GoTrue requires an aal2 session to remove a VERIFIED one (error code
 * `insufficient_aal`) — callers wrap this in useMfaStepUp().run so that case prompts for a code.
 */
export async function unenrollFactor(factorId: string): Promise<void> {
  const { error } = await supabase.auth.mfa.unenroll({ factorId });
  if (error) throw error;
}

function messageOf(error: unknown): string {
  if (!error || typeof error !== 'object') return '';
  const message = (error as { message?: unknown }).message;
  return typeof message === 'string' ? message : '';
}

function codeOf(error: unknown): string {
  if (!error || typeof error !== 'object') return '';
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' ? code : '';
}

/**
 * True when the failure is "this needs an aal2 session": the admin RPCs' `mfa_required`
 * (PostgREST forwards the raised message) or GoTrue's own `insufficient_aal`.
 */
export function needsStepUp(error: unknown): boolean {
  return (
    messageOf(error).includes('mfa_required') ||
    codeOf(error) === 'insufficient_aal' ||
    messageOf(error).includes('insufficient_aal')
  );
}

/** Admin-facing sentence for an enrolment / verification failure. */
export function mfaErrorMessage(error: unknown, fallback = 'Something went wrong. Try again.'): string {
  const code = codeOf(error);
  const message = messageOf(error);
  if (message === 'invalid_code_format') return `Enter the ${TOTP_CODE_LENGTH}-digit code from your authenticator app.`;
  if (message === 'no_verified_factor') return 'Set up an authenticator first, under Admin security.';
  if (code === 'mfa_verification_failed' || /invalid totp code/i.test(message)) {
    return 'That code did not match. Codes change every 30 seconds — try the current one.';
  }
  if (code === 'mfa_challenge_expired') return 'That code expired. Enter the current one.';
  if (code === 'mfa_factor_name_conflict') return 'An authenticator with that name already exists.';
  if (code === 'too_many_enrolled_mfa_factors') return 'Remove an old authenticator before adding another.';
  if (code === 'mfa_totp_enroll_not_enabled' || code === 'mfa_totp_verify_not_enabled') {
    return 'Authenticator sign-in is switched off for this project.';
  }
  if (needsStepUp(error)) return 'Confirm your authenticator code first, then try again.';
  return friendlyErrorMessage(error, fallback);
}
