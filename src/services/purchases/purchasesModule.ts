/**
 * Web / default resolution: there is no store here. Metro picks `purchasesModule.native.ts` on
 * iOS/Android, so `react-native-purchases` is never bundled for web.
 */
export type PurchasesModule = typeof import('react-native-purchases');

export function loadPurchasesModule(): PurchasesModule | null {
  return null;
}
