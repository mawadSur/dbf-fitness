import { Linking, Platform } from 'react-native';
import type { CustomerInfo, PurchasesPackage } from 'react-native-purchases';

import type { RevenueCatConfig } from '../../config/env';
import { loadPurchasesModule } from './purchasesModule';
import { playRedeemUrl, redeemMethodFor } from './redeem';
import type { PaywallIntroOffer, PaywallOffering, PaywallPackage, PurchasesService } from './types';

/** RevenueCat's `PURCHASES_ERROR_CODE` values we branch on (strings in the SDK enum). */
const PURCHASE_CANCELLED = '1';
const PAYMENT_PENDING = '20';
/** `INTRO_ELIGIBILITY_STATUS.INTRO_ELIGIBILITY_STATUS_ELIGIBLE`. */
const INTRO_ELIGIBLE = 2;

const GENERIC_PURCHASE_ERROR = 'The purchase could not be completed. You have not been charged.';
const GENERIC_RESTORE_ERROR = 'Purchases could not be restored. Check your connection and try again.';
const GENERIC_REDEEM_ERROR = 'The code redemption page could not be opened. Please try again.';
/** Shown instead of buying as an anonymous RevenueCat user, which the webhook could never credit. */
export const IDENTITY_ERROR =
  'We could not connect the purchase to your account. Check your connection and try again. You have not been charged.';

function toIntroOffer(pkg: PurchasesPackage): PaywallIntroOffer | null {
  const intro = pkg.product.introPrice;
  if (!intro || typeof intro.priceString !== 'string' || typeof intro.period !== 'string') return null;
  const cycles = Number.isInteger(intro.cycles) && intro.cycles > 0 ? intro.cycles : 1;
  return { priceString: intro.priceString, price: intro.price, period: intro.period, cycles };
}

function toPaywallPackage(pkg: PurchasesPackage, introAllowed: boolean): PaywallPackage {
  return {
    identifier: pkg.identifier,
    productId: pkg.product.identifier,
    title: pkg.product.title,
    priceString: pkg.product.priceString,
    period: pkg.product.subscriptionPeriod ?? null,
    packageType: String(pkg.packageType),
    introOffer: introAllowed ? toIntroOffer(pkg) : null,
  };
}

function errorCode(error: unknown): string | null {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : null;
}

function hasActiveEntitlement(info: CustomerInfo | null | undefined, entitlement: string): boolean {
  return Boolean(info?.entitlements?.active?.[entitlement]);
}

/**
 * The RevenueCat adapter for a configured iOS/Android build.
 *
 * `app_user_id` is the Supabase auth user id (`logIn` after sign-in), so the webhook can write
 * `public.subscriptions` for the right member. Identity calls are serialised: a fast
 * sign-out/sign-in must not let `logOut` land after the next user's `logIn`.
 *
 * A purchase or restore only goes ahead once RevenueCat's current app user id IS that Supabase id
 * (one logIn retry otherwise). A failed logIn used to be swallowed, so the store charged an
 * anonymous `$RCAnonymousID` the webhook can never map to a member.
 *
 * Nothing here grants access. `customerInfo` is used only to word the restore result; the
 * screens re-read entitlement from the server.
 */
export function createRealPurchasesService(config: RevenueCatConfig & { apiKey: string }): PurchasesService {
  let configured = false;
  let identityQueue: Promise<void> = Promise.resolve();
  /** The Supabase user id the app last asked to log in as (null after logOut). */
  let expectedUserId: string | null = null;
  /** SDK packages from the last offering fetch, so a purchase is made with the store object. */
  const packages = new Map<string, PurchasesPackage>();

  const sdk = () => {
    const mod = loadPurchasesModule();
    if (!mod) throw new Error('[purchases] react-native-purchases is unavailable in this binary.');
    return mod.default;
  };

  const configure = () => {
    if (configured) return;
    try {
      const Purchases = sdk();
      if (__DEV__) void Purchases.setLogLevel(Purchases.LOG_LEVEL.WARN).catch(() => undefined);
      Purchases.configure({ apiKey: config.apiKey });
      configured = true;
    } catch (error) {
      console.warn('[purchases] configure failed:', error);
    }
  };

  const enqueue = (task: () => Promise<unknown>) => {
    identityQueue = identityQueue.then(task).then(
      () => undefined,
      (error) => console.warn('[purchases] identity change failed:', error),
    );
    return identityQueue;
  };

  /**
   * True once RevenueCat's app user id equals the signed-in Supabase id, retrying logIn once
   * (behind any queued identity change). False when nobody is signed in or it cannot be fixed.
   */
  const ensureIdentity = async (): Promise<boolean> => {
    await identityQueue;
    const expected = expectedUserId;
    if (!expected) return false;
    const Purchases = sdk();
    const current = await Purchases.getAppUserID().catch(() => null);
    if (current === expected) return true;
    let fixed = false;
    const retry = identityQueue.then(async () => {
      if (expectedUserId !== expected) return;
      await Purchases.logIn(expected);
      fixed = (await Purchases.getAppUserID()) === expected;
    });
    identityQueue = retry.then(
      () => undefined,
      () => undefined,
    );
    try {
      await retry;
    } catch (error) {
      console.warn('[purchases] logIn retry failed:', error);
      return false;
    }
    return fixed;
  };

  /**
   * Product ids whose intro offer this customer may be shown. Google Play only returns offers the
   * account is eligible for, so Android keeps them all. On iOS the product always carries its
   * intro offer, so StoreKit's eligibility decides; UNKNOWN or a failed check hides it (RevenueCat's
   * advice: show the regular price rather than a misleading free trial).
   */
  const introEligible = async (list: PurchasesPackage[]): Promise<Set<string>> => {
    const withIntro = list.filter((pkg) => pkg.product.introPrice).map((pkg) => pkg.product.identifier);
    if (withIntro.length === 0 || Platform.OS !== 'ios') return new Set(withIntro);
    try {
      const statuses = await sdk().checkTrialOrIntroductoryPriceEligibility(withIntro);
      return new Set(withIntro.filter((id) => Number(statuses[id]?.status) === INTRO_ELIGIBLE));
    } catch (error) {
      console.warn('[purchases] intro eligibility check failed:', error);
      return new Set();
    }
  };

  const loadOffering = async (): Promise<PaywallOffering | null> => {
    configure();
    const offerings = await sdk().getOfferings();
    const current = offerings.current;
    packages.clear();
    if (!current || current.availablePackages.length === 0) return null;
    for (const pkg of current.availablePackages) packages.set(pkg.identifier, pkg);
    const eligible = await introEligible(current.availablePackages);
    return {
      identifier: current.identifier,
      packages: current.availablePackages.map((pkg) => toPaywallPackage(pkg, eligible.has(pkg.product.identifier))),
    };
  };

  return {
    isMock: false,
    available: true,
    configure,

    logIn: (userId) => {
      expectedUserId = userId;
      return enqueue(async () => {
        configure();
        await sdk().logIn(userId);
      });
    },

    logOut: () => {
      expectedUserId = null;
      return enqueue(async () => {
        configure();
        const Purchases = sdk();
        // logOut on an anonymous user is an SDK error, not a state we need to leave.
        if (await Purchases.isAnonymous()) return;
        await Purchases.logOut();
      });
    },

    getCurrentOffering: loadOffering,

    async purchasePackage(identifier) {
      try {
        configure();
        if (!(await ensureIdentity())) return { status: 'error', message: IDENTITY_ERROR };
        let pkg = packages.get(identifier);
        if (!pkg) {
          await loadOffering();
          pkg = packages.get(identifier);
        }
        if (!pkg) return { status: 'error', message: 'That plan is no longer available. Pull to refresh.' };
        await sdk().purchasePackage(pkg);
        return { status: 'purchased' };
      } catch (error) {
        const code = errorCode(error);
        if (code === PURCHASE_CANCELLED || (error as { userCancelled?: boolean })?.userCancelled) {
          return { status: 'cancelled' };
        }
        if (code === PAYMENT_PENDING) return { status: 'pending' };
        console.warn('[purchases] purchase failed:', error);
        return { status: 'error', message: GENERIC_PURCHASE_ERROR };
      }
    },

    async restorePurchases() {
      try {
        configure();
        if (!(await ensureIdentity())) return { status: 'error', message: IDENTITY_ERROR };
        const info = await sdk().restorePurchases();
        return { status: 'restored', storeHasEntitlement: hasActiveEntitlement(info, config.entitlement) };
      } catch (error) {
        console.warn('[purchases] restore failed:', error);
        return { status: 'error', message: GENERIC_RESTORE_ERROR };
      }
    },

    async getManagementUrl() {
      try {
        configure();
        const info = await sdk().getCustomerInfo();
        return info.managementURL ?? null;
      } catch {
        return null;
      }
    },

    get redeemMethod() {
      return redeemMethodFor(Platform.OS);
    },

    async presentCodeRedemption(code) {
      const method = redeemMethodFor(Platform.OS);
      try {
        configure();
        // Same rule as purchase: a code redeemed as an anonymous RevenueCat user never reaches
        // the member's row.
        if (!(await ensureIdentity())) return { status: 'error', message: IDENTITY_ERROR };
        if (method === 'sheet') await sdk().presentCodeRedemptionSheet();
        else if (method === 'play_store') await Linking.openURL(playRedeemUrl(code));
        else return { status: 'unavailable' };
        return { status: 'presented' };
      } catch (error) {
        console.warn('[purchases] code redemption failed:', error);
        return { status: 'error', message: GENERIC_REDEEM_ERROR };
      }
    },

    async refreshCustomerInfo() {
      try {
        configure();
        const Purchases = sdk();
        await Purchases.invalidateCustomerInfoCache().catch(() => undefined);
        const info = await Purchases.getCustomerInfo();
        return { storeHasEntitlement: hasActiveEntitlement(info, config.entitlement) };
      } catch {
        return { storeHasEntitlement: false };
      }
    },
  };
}
