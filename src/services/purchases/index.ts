import { Linking, Platform } from 'react-native';

import { readRevenueCatConfig } from '../../config/env';
import { createMockPurchasesService } from './mockPurchasesService';
import { createRealPurchasesService } from './realPurchasesService';
import type { PurchasesService } from './types';

export * from './types';
export { createMockPurchasesService } from './mockPurchasesService';
export { PLAY_REDEEM_URL, playRedeemUrl, redeemMethodFor } from './redeem';

/** Pure selection rule: real RevenueCat only with a platform key, on a native store platform. */
export function shouldUseRealPurchases(input: { apiKey: string | null; os: string }): boolean {
  return Boolean(input.apiKey) && (input.os === 'ios' || input.os === 'android');
}

/**
 * Returns the purchases adapter: RevenueCat when `EXPO_PUBLIC_REVENUECAT_{IOS,ANDROID}_API_KEY`
 * is set for this platform; otherwise the unavailable stand-in (web, Jest, keyless dev builds).
 */
export function createPurchasesService(): PurchasesService {
  const config = readRevenueCatConfig(Platform.OS);
  const { apiKey } = config;
  return apiKey && shouldUseRealPurchases({ apiKey, os: Platform.OS })
    ? createRealPurchasesService({ ...config, apiKey })
    : createMockPurchasesService();
}

let instance: PurchasesService | null = null;

/** The one process-wide adapter (the SDK itself is a singleton, so this must be too). */
export function getPurchasesService(): PurchasesService {
  if (!instance) instance = createPurchasesService();
  return instance;
}

/** Test seam: install a fake adapter (or `null` to rebuild from the environment). */
export function setPurchasesServiceForTests(service: PurchasesService | null) {
  instance = service;
}

/**
 * The store's own subscriptions page, used when RevenueCat has no `managementURL` for this
 * customer. Null on web: there is no store to send anyone to.
 */
export function storeSubscriptionsUrl(os: string): string | null {
  if (os === 'ios') return 'https://apps.apple.com/account/subscriptions';
  if (os === 'android') return 'https://play.google.com/store/account/subscriptions';
  return null;
}

/** True where a "Manage subscription" affordance can lead somewhere. */
export function canManageSubscription(os: string = Platform.OS): boolean {
  return storeSubscriptionsUrl(os) !== null;
}

/**
 * Opens the store's manage-subscription page (RevenueCat's `managementURL`, else the platform
 * page). Resolves false — never throws — when there is nowhere to go or the OS refuses.
 */
export async function openManageSubscription(): Promise<boolean> {
  const fromStore = await getPurchasesService().getManagementUrl();
  const url = fromStore ?? storeSubscriptionsUrl(Platform.OS);
  if (!url) return false;
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}
