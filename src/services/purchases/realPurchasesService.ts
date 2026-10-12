import type { CustomerInfo, PurchasesPackage } from 'react-native-purchases';

import type { RevenueCatConfig } from '../../config/env';
import { loadPurchasesModule } from './purchasesModule';
import type { PaywallOffering, PaywallPackage, PurchasesService } from './types';

/** RevenueCat's `PURCHASES_ERROR_CODE` values we branch on (strings in the SDK enum). */
const PURCHASE_CANCELLED = '1';
const PAYMENT_PENDING = '20';

const GENERIC_PURCHASE_ERROR = 'The purchase could not be completed. You have not been charged.';
const GENERIC_RESTORE_ERROR = 'Purchases could not be restored. Check your connection and try again.';

function toPaywallPackage(pkg: PurchasesPackage): PaywallPackage {
  return {
    identifier: pkg.identifier,
    productId: pkg.product.identifier,
    title: pkg.product.title,
    priceString: pkg.product.priceString,
    period: pkg.product.subscriptionPeriod ?? null,
    packageType: String(pkg.packageType),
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
 * Nothing here grants access. `customerInfo` is used only to word the restore result; the
 * screens re-read entitlement from the server.
 */
export function createRealPurchasesService(config: RevenueCatConfig & { apiKey: string }): PurchasesService {
  let configured = false;
  let identityQueue: Promise<void> = Promise.resolve();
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

  const loadOffering = async (): Promise<PaywallOffering | null> => {
    configure();
    const offerings = await sdk().getOfferings();
    const current = offerings.current;
    packages.clear();
    if (!current || current.availablePackages.length === 0) return null;
    for (const pkg of current.availablePackages) packages.set(pkg.identifier, pkg);
    return { identifier: current.identifier, packages: current.availablePackages.map(toPaywallPackage) };
  };

  return {
    isMock: false,
    available: true,
    configure,

    logIn: (userId) =>
      enqueue(async () => {
        configure();
        await sdk().logIn(userId);
      }),

    logOut: () =>
      enqueue(async () => {
        configure();
        const Purchases = sdk();
        // logOut on an anonymous user is an SDK error, not a state we need to leave.
        if (await Purchases.isAnonymous()) return;
        await Purchases.logOut();
      }),

    getCurrentOffering: loadOffering,

    async purchasePackage(identifier) {
      try {
        configure();
        await identityQueue;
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
        await identityQueue;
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
  };
}
