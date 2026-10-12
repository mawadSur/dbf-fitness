// Store code redemption (legacy buyers of the paid app get one free month of membership).
//
// The codes are the stores' own: Apple subscription Offer Codes (redeemed in Apple's sheet) and
// Google Play promo codes (redeemed on Play's redeem page). The app never checks a code itself —
// an app-specific unlock code would break Apple 3.1.1 — it only opens the store's UI and then
// reads the result back from the server like any purchase.
import type { RedeemMethod } from './types';

export const PLAY_REDEEM_URL = 'https://play.google.com/redeem';

/** Play promo codes are short alphanumerics; anything else is not forwarded into the URL. */
const CODE_RE = /^[A-Za-z0-9-]{4,64}$/;

/** The redemption UI each store platform has. */
export function redeemMethodFor(os: string): RedeemMethod {
  if (os === 'ios') return 'sheet';
  if (os === 'android') return 'play_store';
  return null;
}

/**
 * Play's redeem page, prefilled with `code` when it looks like a code (spaces dropped). Anything
 * else opens the bare page, where the member types it into Google Play itself.
 */
export function playRedeemUrl(code?: string | null): string {
  const cleaned = (code ?? '').replace(/\s+/g, '');
  return CODE_RE.test(cleaned) ? `${PLAY_REDEEM_URL}?code=${encodeURIComponent(cleaned)}` : PLAY_REDEEM_URL;
}
