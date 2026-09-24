import { Linking } from 'react-native';

// A deliberate small duplicate of src/components/subscription/billing.ts's gate (owned
// elsewhere): this feature must not depend on the subscription component tree. See that
// file's STORE-COMPLIANCE FLAG comment for the full Apple 3.1.1/3.1.3 + Google Play
// Payments-policy reasoning. Both copies must stay in sync.
function billingLinkAllowed(): boolean {
  return process.env.EXPO_PUBLIC_ALLOW_EXTERNAL_BILLING_LINK === 'true';
}

/**
 * Where "Renew" / "Subscribe" goes — `null` whenever a link must not be shown, which is
 * either because the store-compliance flag is off or because no URL was configured.
 * Unset in dev/store builds: callers show "Contact your coach to renew".
 */
export function billingUrl(): string | null {
  if (!billingLinkAllowed()) return null;
  const url = process.env.EXPO_PUBLIC_BILLING_URL?.trim();
  return url ? url : null;
}

/** Opens the billing page; resolves false (never throws) when unset or the OS refuses the link. */
export async function openBilling(): Promise<boolean> {
  const url = billingUrl();
  if (!url) return false;
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}

export const CONTACT_COACH_TO_RENEW = 'Contact your coach to renew.';
