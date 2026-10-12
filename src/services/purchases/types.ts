/**
 * The app's view of in-app purchase, deliberately narrower than the RevenueCat SDK.
 *
 * Screens never import `react-native-purchases`: they talk to a {@link PurchasesService}, which is
 * the real RevenueCat adapter on a configured iOS/Android build and an "unavailable" stand-in
 * everywhere else (web, Jest, a dev build without a key). Nothing here grants access — the
 * server decides entitlement from `public.subscriptions`, which the RevenueCat webhook fills.
 */

export type PaywallPackage = {
  /** RevenueCat package identifier (e.g. `$rc_monthly`). */
  identifier: string;
  /** Store product id, for logs and tests. */
  productId: string;
  /** Store-localized product title. */
  title: string;
  /** Store-localized price, e.g. "$9.99" — always shown verbatim, never recomputed. */
  priceString: string;
  /** ISO 8601 billing period from the store (`P1M`, `P1Y`), or null when the store gave none. */
  period: string | null;
  /** RevenueCat package type (`MONTHLY`, `ANNUAL`, …) — the fallback when `period` is null. */
  packageType: string;
  /**
   * The store's introductory offer (free trial or intro price) when THIS customer can get it,
   * else null. On iOS the adapter drops it unless StoreKit says the customer is eligible, so the
   * paywall never advertises a free month someone cannot have (Apple 3.1.2).
   */
  introOffer: PaywallIntroOffer | null;
};

export type PaywallIntroOffer = {
  /** Store-localized intro price per period, e.g. "$0.00" or "$4.99" — shown verbatim. */
  priceString: string;
  /** Numeric intro price; 0 is a free trial. */
  price: number;
  /** ISO 8601 length of ONE intro period (`P1M`, `P7D`). */
  period: string;
  /** How many intro periods (a free month is `P1M` × 1). */
  cycles: number;
};

export type PaywallOffering = {
  identifier: string;
  packages: PaywallPackage[];
};

export type PurchaseOutcome =
  | { status: 'purchased' }
  | { status: 'cancelled' }
  /** Ask-to-Buy / deferred payment: the store has not charged yet. */
  | { status: 'pending' }
  | { status: 'unavailable' }
  | { status: 'error'; message: string };

export type RestoreOutcome =
  /**
   * `storeHasEntitlement` is a HINT for copy only ("nothing to restore"); access is still read
   * back from the server once the webhook lands.
   */
  | { status: 'restored'; storeHasEntitlement: boolean }
  | { status: 'unavailable' }
  | { status: 'error'; message: string };

/**
 * How this build lets a member redeem a store code (legacy buyers get one free month):
 * `sheet` = Apple's offer-code redemption sheet, `play_store` = the Google Play redeem page,
 * null = nowhere (web, Jest, a keyless build). There is deliberately no in-app code check:
 * only the stores validate codes (Apple 3.1.1).
 */
export type RedeemMethod = 'sheet' | 'play_store' | null;

export type RedeemOutcome =
  /** The store's own redemption UI was shown; the app learns the result when it returns. */
  | { status: 'presented' }
  | { status: 'unavailable' }
  | { status: 'error'; message: string };

export interface PurchasesService {
  /** True for the stand-in used on web / in tests / in a build without a RevenueCat key. */
  isMock: boolean;
  /** False when this build cannot sell a subscription at all; the paywall says so neutrally. */
  available: boolean;
  /** Idempotent. Called once at app start; every other method also calls it first. */
  configure(): void;
  /** Ties purchases to the Supabase user id (the webhook's `app_user_id`). Never throws. */
  logIn(userId: string): Promise<void>;
  /** Back to an anonymous RevenueCat user on sign-out. Never throws. */
  logOut(): Promise<void>;
  /** The current offering, or null when none is configured. Throws on a network/store failure. */
  getCurrentOffering(): Promise<PaywallOffering | null>;
  purchasePackage(identifier: string): Promise<PurchaseOutcome>;
  restorePurchases(): Promise<RestoreOutcome>;
  /** Store "manage subscription" URL for the signed-in customer, or null. Never throws. */
  getManagementUrl(): Promise<string | null>;
  /** Where a store code can be redeemed in this build (see {@link RedeemMethod}). */
  redeemMethod: RedeemMethod;
  /**
   * Opens the store's code redemption (iOS sheet / Play redeem page, prefilled with `code` when it
   * looks like one). Never throws.
   */
  presentCodeRedemption(code?: string): Promise<RedeemOutcome>;
  /**
   * Re-reads customerInfo from RevenueCat, bypassing its cache (after a code was redeemed outside
   * the app). Like restore, `storeHasEntitlement` is a HINT; access still comes from the
   * server. Right after a redemption it can still be false while the SDK posts the transaction,
   * so the paywall re-reads it a few times before saying nothing was redeemed. Never throws
   * (false on failure).
   */
  refreshCustomerInfo(): Promise<{ storeHasEntitlement: boolean }>;
}
